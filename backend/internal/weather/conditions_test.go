package weather

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestCondition(t *testing.T) {
	cases := map[int]string{
		0: "clear", 1: "clear", 2: "cloudy", 3: "cloudy", 45: "fog", 48: "fog",
		51: "rain", 57: "rain", 61: "rain", 67: "rain", 80: "rain", 82: "rain",
		71: "snow", 77: "snow", 85: "snow", 86: "snow", 95: "storm", 99: "storm",
		4: "", 58: "", 70: "", 83: "", -1: "",
	}
	for code, want := range cases {
		assert.Equal(t, want, Condition(code), "code %d", code)
	}
}
