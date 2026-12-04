package weather

import (
	"fmt"
	"math"
	"strings"
)

// Summarize renders a one-line description of the hours, or "" when there are none.
func Summarize(hours []Hour) string {
	if len(hours) == 0 {
		return ""
	}
	first, last := hours[0], hours[len(hours)-1]
	var maxGust, precip, snow float64
	for _, h := range hours {
		maxGust = math.Max(maxGust, h.GustsMph)
		precip += h.PrecipitationIn
		snow += h.SnowfallIn
	}

	var b strings.Builder
	t0, tN := math.Round(first.TemperatureF)+0, math.Round(last.TemperatureF)+0 // +0 turns -0 into 0
	if last.Condition != first.Condition {
		fmt.Fprintf(&b, "%s → %s", capitalize(first.Condition), capitalize(last.Condition))
		if tN != t0 {
			fmt.Fprintf(&b, " %.0f°F → %.0f°F", t0, tN)
		} else {
			fmt.Fprintf(&b, " %.0f°F", t0)
		}
	} else {
		fmt.Fprintf(&b, "%s %.0f°F", capitalize(first.Condition), t0)
		if tN != t0 {
			fmt.Fprintf(&b, " → %.0f°F", tN)
		}
	}
	if g := math.Round(maxGust); g >= 15 {
		fmt.Fprintf(&b, ", wind gusts to %.0f mph", g)
	}
	if precip > 0 {
		fmt.Fprintf(&b, ", %.2f in precipitation", precip) // includes snow's water equivalent
	}
	if snow > 0 {
		fmt.Fprintf(&b, ", %.1f in snow", snow)
	}
	return b.String()
}

func capitalize(s string) string {
	if s == "" {
		return s
	}
	return strings.ToUpper(s[:1]) + s[1:]
}
