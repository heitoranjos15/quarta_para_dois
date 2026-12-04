package weather

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSummarize(t *testing.T) {
	assert.Equal(t, "", Summarize(nil))

	assert.Equal(t, "Clear 56°F → 49°F, wind gusts to 17 mph", Summarize([]Hour{
		{Condition: "clear", TemperatureF: 56.2, GustsMph: 9},
		{Condition: "clear", TemperatureF: 52, GustsMph: 17.4},
		{Condition: "clear", TemperatureF: 49.1, GustsMph: 12},
	}))

	assert.Equal(t, "Cloudy 40°F", Summarize([]Hour{
		{Condition: "cloudy", TemperatureF: 40, GustsMph: 10},
		{Condition: "cloudy", TemperatureF: 40.2, GustsMph: 14},
	}))

	assert.Equal(t, "Clear → Rain 61°F → 58°F, 0.12 in rain", Summarize([]Hour{
		{Condition: "clear", TemperatureF: 61, PrecipitationIn: 0.05},
		{Condition: "rain", TemperatureF: 58, PrecipitationIn: 0.07},
	}))

	assert.Equal(t, "Snow 30°F, wind gusts to 20 mph, 1.5 in snow", Summarize([]Hour{
		{Condition: "snow", TemperatureF: 30, GustsMph: 20, SnowfallIn: 1.5},
	}))

	assert.Equal(t, "Cloudy 0°F", Summarize([]Hour{{Condition: "cloudy", TemperatureF: -0.2}}))
}
