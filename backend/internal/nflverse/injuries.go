package nflverse

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"time"

	"github.com/apache/arrow/go/v16/arrow"
	"github.com/apache/arrow/go/v16/arrow/array"
	"github.com/apache/arrow/go/v16/arrow/memory"
	"github.com/apache/arrow/go/v16/parquet"
	"github.com/apache/arrow/go/v16/parquet/file"
	"github.com/apache/arrow/go/v16/parquet/pqarrow"
)

// firstInjurySeason is the first season nflverse publishes injury reports for.
const firstInjurySeason = 2009

var (
	ErrInjuriesNotAvailable = errors.New("injury data not available for this season")
	ErrInjuriesNotPublished = errors.New("injury report not published yet")
)

// Injury is one player's row of the weekly injury report.
type Injury struct {
	Season, Week                   int
	Team, Name, Position           string
	ReportInjury, ReportStatus     string // report_primary_injury, report_status ("" when null)
	PracticeInjury, PracticeStatus string // practice_primary_injury, practice_status
}

// injuriesState is the last good download of a season. Guarded by Client.mu.
type injuriesState struct {
	rows      []Injury
	fetchedAt time.Time
}

// Injuries returns a season's injury report rows. They are kept in memory and
// downloaded again at most once per Options.InjuriesRefetch; if a refetch fails the
// last good rows are served.
func (c *Client) Injuries(ctx context.Context, season int) ([]Injury, error) {
	if season < firstInjurySeason {
		return nil, ErrInjuriesNotAvailable
	}
	if rows, ok := c.freshInjuries(season); ok {
		return rows, nil
	}

	result, err, _ := c.sfGroup.Do(fmt.Sprintf("injuries:%d", season), func() (any, error) {
		// Shared by every waiter, so one caller giving up must not cancel it.
		return c.downloadInjuries(context.WithoutCancel(ctx), season)
	})
	if err != nil {
		return nil, err
	}
	return result.([]Injury), nil
}

func (c *Client) freshInjuries(season int) ([]Injury, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	st, ok := c.injuries[season]
	if !ok || c.opts.Now().Sub(st.fetchedAt) >= c.opts.InjuriesRefetch {
		return nil, false
	}
	return st.rows, true
}

func (c *Client) downloadInjuries(ctx context.Context, season int) ([]Injury, error) {
	// A caller that waited on a download that just finished has fresh rows already.
	if rows, ok := c.freshInjuries(season); ok {
		return rows, nil
	}

	rows, err := c.fetchInjuries(ctx, season)

	c.mu.Lock()
	defer c.mu.Unlock()
	st, had := c.injuries[season]
	if err != nil {
		if !had {
			return nil, err
		}
		slog.Warn("injuries refetch failed, serving last good rows", "season", season, "err", err)
		st.fetchedAt = c.opts.Now() // don't retry on every request during an outage
		return st.rows, nil
	}
	c.injuries[season] = &injuriesState{rows: rows, fetchedAt: c.opts.Now()}
	return rows, nil
}

func (c *Client) fetchInjuries(ctx context.Context, season int) ([]Injury, error) {
	data, err := c.download(ctx, fmt.Sprintf(c.opts.InjuriesURLFormat, season))
	if errors.Is(err, errDownloadNotFound) {
		return nil, ErrInjuriesNotPublished
	}
	if err != nil {
		return nil, err
	}
	return ParseInjuries(bytes.NewReader(data))
}

// ParseInjuries reads an nflverse injuries parquet file. Columns are located by name
// and nulls become "".
func ParseInjuries(r parquet.ReaderAtSeeker) ([]Injury, error) {
	pf, err := file.NewParquetReader(r)
	if err != nil {
		return nil, err
	}
	defer func() { _ = pf.Close() }()

	arrowReader, err := pqarrow.NewFileReader(pf, pqarrow.ArrowReadProperties{BatchSize: 8192}, memory.DefaultAllocator)
	if err != nil {
		return nil, err
	}
	schema, err := arrowReader.Schema()
	if err != nil {
		return nil, err
	}

	wanted := map[string]bool{
		"season": true, "week": true, "team": true, "full_name": true, "position": true,
		"report_primary_injury": true, "report_status": true,
		"practice_primary_injury": true, "practice_status": true,
	}
	var cols []int
	for i, f := range schema.Fields() {
		if wanted[f.Name] {
			cols = append(cols, i)
		}
	}

	recordReader, err := arrowReader.GetRecordReader(context.Background(), cols, nil)
	if err != nil {
		return nil, err
	}
	defer recordReader.Release()

	var rows []Injury
	for recordReader.Next() {
		batch := recordReader.Record()
		setters, err := injurySetters(batch)
		if err != nil {
			return nil, err
		}
		for row := 0; row < int(batch.NumRows()); row++ {
			var in Injury
			for _, set := range setters {
				set(&in, row)
			}
			rows = append(rows, in)
		}
	}
	if err := recordReader.Err(); err != nil && !errors.Is(err, io.EOF) {
		return nil, err
	}
	return rows, nil
}

// injurySetters resolves each column of the batch once, so the row loop does no lookups.
func injurySetters(batch arrow.Record) ([]func(*Injury, int), error) {
	strField := map[string]func(*Injury) *string{
		"team":                    func(in *Injury) *string { return &in.Team },
		"full_name":               func(in *Injury) *string { return &in.Name },
		"position":                func(in *Injury) *string { return &in.Position },
		"report_primary_injury":   func(in *Injury) *string { return &in.ReportInjury },
		"report_status":           func(in *Injury) *string { return &in.ReportStatus },
		"practice_primary_injury": func(in *Injury) *string { return &in.PracticeInjury },
		"practice_status":         func(in *Injury) *string { return &in.PracticeStatus },
	}
	intField := map[string]func(*Injury) *int{
		"season": func(in *Injury) *int { return &in.Season },
		"week":   func(in *Injury) *int { return &in.Week },
	}

	var setters []func(*Injury, int)
	for i, f := range batch.Schema().Fields() {
		col := batch.Column(i)
		if dst, ok := strField[f.Name]; ok {
			c, ok := col.(*array.String)
			if !ok {
				return nil, fmt.Errorf("column %s: want string, got %s", f.Name, col.DataType())
			}
			setters = append(setters, func(in *Injury, row int) {
				if !c.IsNull(row) {
					*dst(in) = c.Value(row)
				}
			})
		} else if dst, ok := intField[f.Name]; ok {
			get, err := intGetter(col)
			if err != nil {
				return nil, fmt.Errorf("column %s: %w", f.Name, err)
			}
			setters = append(setters, func(in *Injury, row int) {
				if !col.IsNull(row) {
					*dst(in) = int(get(row))
				}
			})
		}
	}
	return setters, nil
}
