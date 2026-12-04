package weather

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestStadiumCoord(t *testing.T) {
	c, ok := StadiumCoord("GNB00")
	assert.True(t, ok)
	assert.Equal(t, Coord{Lat: 44.501, Lon: -88.062}, c)

	ids := []string{
		"ATL00", "ATL97", "BAL00", "BOS00", "BUF00", "CAR00", "CHI98", "CIN00", "CLE00",
		"DAL00", "DEN00", "DET00", "FRA00", "GER00", "GNB00", "HOU00", "IND00", "JAX00",
		"KAN00", "LAX01", "LAX97", "LAX99", "LON00", "LON01", "LON02", "MAD01", "MEL00",
		"MEX00", "MIA00", "MIN01", "MUN01", "NAS00", "NOR00", "NYC01", "OAK00", "PAR00",
		"PHI00", "PHO00", "PIT00", "RIO00", "SAO00", "SDG00", "SEA00", "SFO01", "TAM00",
		"VEG00", "WAS00",
	}
	assert.Len(t, ids, 47)
	for _, id := range ids {
		_, ok := StadiumCoord(id)
		assert.True(t, ok, id)
	}
	assert.Len(t, stadiumCoords, 47)

	_, ok = StadiumCoord("XXX00")
	assert.False(t, ok)
}
