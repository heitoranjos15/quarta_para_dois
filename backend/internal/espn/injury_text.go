package espn

import "regexp"

// InGameInjury is a player hurt during a game, as announced in play text.
// Team is ESPN's abbreviation as written ("DAL", "WSH").
type InGameInjury struct {
	Team, Player  string
	Quarter       int
	Clock         string
	Returned      bool
	ReturnQuarter int
	ReturnClock   string
}

const playerRef = `\b([A-Z]{2,3})-(?:\d+-)?([A-Z][a-z]{0,3}\.[A-Za-z.'\- ]+?)`

var (
	injuredRe  = regexp.MustCompile(playerRef + ` was injured during the play`)
	returnedRe = regexp.MustCompile(`Injury Update: ` + playerRef + ` has returned to the game`)
)

// ParseInGameInjuries extracts injuries and returns from play text, in play
// order. A return closes the most recent unreturned injury of that player.
func ParseInGameInjuries(plays []SummaryPlay) []InGameInjury {
	var out []InGameInjury
	for _, p := range plays {
		for _, m := range injuredRe.FindAllStringSubmatch(p.Text, -1) {
			out = append(out, InGameInjury{Team: m[1], Player: m[2], Quarter: p.Quarter, Clock: p.Clock})
		}
		for _, m := range returnedRe.FindAllStringSubmatch(p.Text, -1) {
			for i := len(out) - 1; i >= 0; i-- {
				if in := &out[i]; !in.Returned && in.Team == m[1] && in.Player == m[2] {
					in.Returned, in.ReturnQuarter, in.ReturnClock = true, p.Quarter, p.Clock
					break
				}
			}
		}
	}
	return out
}
