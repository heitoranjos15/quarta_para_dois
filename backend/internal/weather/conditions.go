package weather

// Condition buckets a WMO weather code; an unknown code gives "".
func Condition(wmoCode int) string {
	switch {
	case wmoCode == 0 || wmoCode == 1:
		return "clear"
	case wmoCode == 2 || wmoCode == 3:
		return "cloudy"
	case wmoCode == 45 || wmoCode == 48:
		return "fog"
	case wmoCode >= 51 && wmoCode <= 57, wmoCode >= 61 && wmoCode <= 67, wmoCode >= 80 && wmoCode <= 82:
		return "rain"
	case wmoCode >= 71 && wmoCode <= 77, wmoCode == 85, wmoCode == 86:
		return "snow"
	case wmoCode >= 95 && wmoCode <= 99:
		return "storm"
	}
	return ""
}
