// An interface hands over several inputs at once, and the bass is plugged into one of them.
// This follows the level of each and returns the one in use, without flapping between them.
export function createChannelPicker() {
  const levels = []
  let chosen = 0
  return (channels) => {
    if (!channels || channels.length === 0) return null
    for (let c = 0; c < channels.length; c++) {
      let sum = 0
      const data = channels[c]
      for (let i = 0; i < data.length; i += 4) sum += data[i] * data[i]
      levels[c] = (levels[c] ?? 0) * 0.98 + sum * 0.02
    }
    if (chosen >= channels.length) chosen = 0
    for (let c = 0; c < channels.length; c++) {
      if (levels[c] > levels[chosen] * 4) chosen = c // only move to an input that is clearly louder
    }
    return channels[chosen]
  }
}
