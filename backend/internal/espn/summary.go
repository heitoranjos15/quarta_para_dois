package espn

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
)

type Official struct {
	Name     string
	Position string
	Order    int
}

// Line is an opening and closing value; nil when ESPN gives nothing parseable.
type Line struct{ Open, Close *float64 }

type Odds struct {
	Provider      string
	SpreadHome    Line // home team's spread: -3 = home favored by 3
	Total         Line
	MoneylineHome Line
	MoneylineAway Line
}

type SummaryPlay struct {
	Text    string
	Quarter int
	Clock   string // "15:00"
}

type Summary struct {
	Status      Status
	Kickoff     time.Time  // zero when ESPN gives no parseable date
	Officials   []Official // Referee first, then by Order
	VenueGrass  *bool
	VenueIndoor *bool
	Odds        *Odds // pickcenter[0]; nil when absent
	Plays       []SummaryPlay
	TeamStats   []TeamStat    // ESPN order, home and away paired by position
	Players     []BoxCategory // away team's categories first, then home, each in ESPN order
	HomeColor   TeamColor
	AwayColor   TeamColor
}

// TeamStat is one box score team-stat row, with ESPN's display values.
type TeamStat struct{ Name, Label, Home, Away string }

type BoxAthlete struct {
	Name      string // athlete.displayName
	FirstName string
	LastName  string
	Jersey    string
	Stats     []string
}

// BoxCategory is one player-stat table (passing, rushing, ...) for one team.
type BoxCategory struct {
	Team     string // normalized abbreviation
	Name     string // ESPN name: passing, rushing, receiving, ...
	Labels   []string
	Totals   []string
	Athletes []BoxAthlete
}

// Summary fetches ESPN's game summary for one ESPN event id.
func (c *Client) Summary(ctx context.Context, espnID string) (Summary, error) {
	key := fmt.Sprintf("espn:%s:summary:%s", cacheVersion, espnID)
	var cached Summary
	if ok, err := c.cache.Get(ctx, key, &cached); err != nil {
		slog.Warn("cache get", "key", key, "err", err)
	} else if ok {
		return cached, nil
	}

	s, err := c.fetchSummary(ctx, fmt.Sprintf("%s/summary?event=%s", c.base, espnID))
	if err != nil {
		return Summary{}, err
	}
	if ttl, cacheable := summaryTTL(s, c.now()); cacheable {
		if err := c.cache.Set(ctx, key, s, ttl); err != nil {
			slog.Warn("cache set", "key", key, "err", err)
		}
	}
	return s, nil
}

// summaryTTL: finished games are kept 30 days, live ones not at all. Scheduled ones are kept
// 1 hour, or only until kickoff if that is sooner (recheckTTL once kickoff has passed), so a
// pre-game summary is never served into the live game — the same rule as scoreboardTTL.
func summaryTTL(s Summary, now time.Time) (time.Duration, bool) {
	switch s.Status {
	case StatusFinal:
		return finalTTL, true
	case StatusInProgress:
		return 0, false
	}
	if s.Kickoff.IsZero() {
		return upcomingTTL, true
	}
	return min(upcomingTTL, max(s.Kickoff.Sub(now), recheckTTL)), true
}

func (c *Client) fetchSummary(ctx context.Context, url string) (Summary, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return Summary{}, err
	}
	req.Header.Set("Accept", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return Summary{}, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return Summary{}, fmt.Errorf("ESPN returned status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return Summary{}, err
	}
	var raw rawSummary
	if err := json.Unmarshal(body, &raw); err != nil {
		return Summary{}, err
	}
	return raw.toSummary(), nil
}

type rawSummary struct {
	Header struct {
		Competitions []struct {
			Date        string    `json:"date"`
			Status      rawStatus `json:"status"`
			Competitors []struct {
				HomeAway string `json:"homeAway"`
				Team     struct {
					ID string `json:"id"`
				} `json:"team"`
			} `json:"competitors"`
		} `json:"competitions"`
	} `json:"header"`
	GameInfo struct {
		Officials []struct {
			FullName string `json:"fullName"`
			Position struct {
				Name string `json:"name"`
			} `json:"position"`
			Order int `json:"order"`
		} `json:"officials"`
		Venue struct {
			Grass  *bool `json:"grass"`
			Indoor *bool `json:"indoor"`
		} `json:"venue"`
	} `json:"gameInfo"`
	Boxscore struct {
		Teams []struct {
			Team struct {
				ID             string `json:"id"`
				Abbreviation   string `json:"abbreviation"`
				Color          string `json:"color"`
				AlternateColor string `json:"alternateColor"`
			} `json:"team"`
			Statistics []struct {
				Name         string `json:"name"`
				Label        string `json:"label"`
				DisplayValue string `json:"displayValue"`
			} `json:"statistics"`
		} `json:"teams"`
		Players []struct {
			Team struct {
				ID           string `json:"id"`
				Abbreviation string `json:"abbreviation"`
			} `json:"team"`
			Statistics []struct {
				Name     string   `json:"name"`
				Labels   []string `json:"labels"`
				Totals   []string `json:"totals"`
				Athletes []struct {
					Athlete struct {
						DisplayName string `json:"displayName"`
						FirstName   string `json:"firstName"`
						LastName    string `json:"lastName"`
						Jersey      string `json:"jersey"`
					} `json:"athlete"`
					Stats []string `json:"stats"`
				} `json:"athletes"`
			} `json:"statistics"`
		} `json:"players"`
	} `json:"boxscore"`
	Pickcenter []rawOdds `json:"pickcenter"`
	Drives     struct {
		Previous []rawDrive `json:"previous"`
		Current  *rawDrive  `json:"current"`
	} `json:"drives"`
}

// rawOdds is one betting-line entry; the scoreboard's odds and the summary's pickcenter share it.
type rawOdds struct {
	Provider struct {
		Name string `json:"name"`
	} `json:"provider"`
	PointSpread struct {
		Home rawOpenClose `json:"home"`
	} `json:"pointSpread"`
	Total struct {
		Over rawOpenClose `json:"over"`
	} `json:"total"`
	Moneyline struct {
		Home rawOpenClose `json:"home"`
		Away rawOpenClose `json:"away"`
	} `json:"moneyline"`
}

func (o rawOdds) toOdds() *Odds {
	return &Odds{
		Provider:      o.Provider.Name,
		SpreadHome:    o.PointSpread.Home.line(func(x rawPrice) string { return x.Line }),
		Total:         o.Total.Over.line(func(x rawPrice) string { return x.Line }),
		MoneylineHome: o.Moneyline.Home.line(func(x rawPrice) string { return x.Odds }),
		MoneylineAway: o.Moneyline.Away.line(func(x rawPrice) string { return x.Odds }),
	}
}

type rawOpenClose struct {
	Open  rawPrice `json:"open"`
	Close rawPrice `json:"close"`
}

type rawPrice struct {
	Line string `json:"line"`
	Odds string `json:"odds"`
}

type rawDrive struct {
	Plays []struct {
		Text   string `json:"text"`
		Period struct {
			Number int `json:"number"`
		} `json:"period"`
		Clock struct {
			DisplayValue string `json:"displayValue"`
		} `json:"clock"`
	} `json:"plays"`
}

func (r rawSummary) toSummary() Summary {
	s := Summary{
		Status:      StatusScheduled,
		VenueGrass:  r.GameInfo.Venue.Grass,
		VenueIndoor: r.GameInfo.Venue.Indoor,
	}
	if len(r.Header.Competitions) > 0 {
		s.Status = r.Header.Competitions[0].Status.mapped()
		s.Kickoff = parseESPNDate(r.Header.Competitions[0].Date)
	}

	for _, o := range r.GameInfo.Officials {
		s.Officials = append(s.Officials, Official{Name: o.FullName, Position: o.Position.Name, Order: o.Order})
	}
	slices.SortStableFunc(s.Officials, func(a, b Official) int {
		if ra, rb := a.Position == "Referee", b.Position == "Referee"; ra != rb {
			if ra {
				return -1
			}
			return 1
		}
		return cmp.Compare(a.Order, b.Order)
	})

	if len(r.Pickcenter) > 0 {
		s.Odds = r.Pickcenter[0].toOdds()
	}

	drives := r.Drives.Previous
	if r.Drives.Current != nil {
		drives = append(slices.Clone(drives), *r.Drives.Current)
	}
	for _, d := range drives {
		for _, p := range d.Plays {
			s.Plays = append(s.Plays, SummaryPlay{Text: p.Text, Quarter: p.Period.Number, Clock: p.Clock.DisplayValue})
		}
	}
	r.addBoxScore(&s)
	return s
}

// addBoxScore fills team stats, player categories and colors. Home/away come from the
// header competitors matched by team id; absent data stays empty.
func (r rawSummary) addBoxScore(s *Summary) {
	homeID := ""
	awayID := ""
	if len(r.Header.Competitions) > 0 {
		for _, c := range r.Header.Competitions[0].Competitors {
			switch c.HomeAway {
			case "home":
				homeID = c.Team.ID
			case "away":
				awayID = c.Team.ID
			}
		}
	}
	teams := r.Boxscore.Teams
	home, away := -1, -1
	for i, t := range teams {
		switch t.Team.ID {
		case homeID:
			home = i
		case awayID:
			away = i
		}
	}
	if home >= 0 {
		s.HomeColor = TeamColor{Primary: teams[home].Team.Color, Alternate: teams[home].Team.AlternateColor}
	}
	if away >= 0 {
		s.AwayColor = TeamColor{Primary: teams[away].Team.Color, Alternate: teams[away].Team.AlternateColor}
	}
	// Before kickoff ESPN fills these with season averages, not game stats.
	if home >= 0 && away >= 0 && s.Status != StatusScheduled {
		h, a := teams[home].Statistics, teams[away].Statistics
		// Paired by position: ESPN repeats the name "Interceptions thrown".
		for i, st := range h {
			row := TeamStat{Name: st.Name, Label: st.Label, Home: st.DisplayValue}
			if i < len(a) {
				row.Away = a[i].DisplayValue
			}
			s.TeamStats = append(s.TeamStats, row)
		}
	}
	for _, id := range []string{awayID, homeID} {
		for _, p := range r.Boxscore.Players {
			if p.Team.ID != id {
				continue
			}
			for _, st := range p.Statistics {
				cat := BoxCategory{Team: NormalizeAbbr(p.Team.Abbreviation), Name: st.Name, Labels: st.Labels, Totals: st.Totals}
				for _, a := range st.Athletes {
					cat.Athletes = append(cat.Athletes, BoxAthlete{
						Name: a.Athlete.DisplayName, FirstName: a.Athlete.FirstName,
						LastName: a.Athlete.LastName, Jersey: a.Athlete.Jersey, Stats: a.Stats,
					})
				}
				s.Players = append(s.Players, cat)
			}
		}
	}
}

func (oc rawOpenClose) line(pick func(rawPrice) string) Line {
	return Line{Open: parseLine(pick(oc.Open)), Close: parseLine(pick(oc.Close))}
}

// parseLine reads ESPN's betting strings: "+1.5", "-3", "o54.5", "u54.5", "-166", "EVEN", and "PK" (a pick'em spread, 0).
// Anything else is nil rather than a guess.
func parseLine(s string) *float64 {
	s = strings.TrimSpace(s)
	if strings.EqualFold(s, "even") {
		v := 100.0
		return &v
	}
	if strings.EqualFold(s, "pk") {
		v := 0.0
		return &v
	}
	s = strings.TrimLeft(s, "oOuU")
	v, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return nil
	}
	return &v
}
