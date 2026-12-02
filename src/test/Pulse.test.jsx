import { act, render, screen, fireEvent } from '@testing-library/react'
import { Pulse } from '../components/Pulse'

const key = (name) => screen.getByRole('button', { name: new RegExp(`^${name}`) })

describe('Pulse', () => {
  beforeEach(() => localStorage.clear())

  it('shows the device with its controls', () => {
    render(<Pulse />)
    expect(screen.getByRole('heading', { name: 'pulse' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tap tempo' })).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: 'Tempo' })).toHaveAttribute('aria-valuenow', '120')
    expect(screen.getAllByRole('button', { name: /^Beat \d/ })).toHaveLength(4)
  })

  it('up and down turn the wheel', () => {
    render(<Pulse />)
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    fireEvent.keyDown(window, { key: 'ArrowUp', shiftKey: true })
    expect(screen.getByRole('slider', { name: 'Tempo' })).toHaveAttribute('aria-valuenow', '131')
  })

  it('a light key hands the wheel to its setting, and takes it back', () => {
    render(<Pulse />)
    fireEvent.click(key('Meter'))
    expect(key('Meter')).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    expect(screen.getByRole('slider', { name: 'Meter' })).toHaveAttribute('aria-valuetext', '5/4')
    expect(screen.getAllByRole('button', { name: /^Beat \d/ })).toHaveLength(5)
    fireEvent.click(key('Meter'))
    expect(screen.getByRole('slider', { name: 'Tempo' })).toBeInTheDocument()
  })

  it('a dark key switches on with one press and off with the next', () => {
    render(<Pulse />)
    expect(key('Climb')).toHaveAccessibleName('Climb, off')
    fireEvent.click(key('Climb'))
    expect(key('Climb')).toHaveAccessibleName('Climb, on')
    expect(screen.getByRole('slider', { name: 'Climb' })).toBeInTheDocument()
    fireEvent.click(key('Climb'))
    expect(key('Climb')).toHaveAccessibleName('Climb, off')
  })

  it('every setting of a key can be reached: by its name on the glass or with the arrows', () => {
    render(<Pulse />)
    fireEvent.click(key('Climb'))
    expect(screen.getByRole('tab', { name: 'To' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('tab', { name: 'Step' }))
    fireEvent.keyDown(window, { key: 'ArrowDown' })
    expect(screen.getByRole('slider', { name: 'Climb' })).toHaveAttribute('aria-valuetext', '4 bpm')
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Every' })).toHaveAttribute('aria-selected', 'true')
  })

  it('a switched-on key pressed from the tempo screen shows its settings instead of switching off', () => {
    render(<Pulse />)
    fireEvent.click(key('Gap'))
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(key('Gap'))
    expect(key('Gap')).toHaveAccessibleName('Gap, on')
    expect(screen.getByRole('slider', { name: 'Gap' })).toBeInTheDocument()
  })

  it('Divide keeps its clicks, swing, mix and shift together', () => {
    render(<Pulse />)
    fireEvent.click(key('Divide'))
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Clicks', 'Swing', 'Mix', 'Shift'])
  })

  it('Groove puts a drummer in place of the click', () => {
    render(<Pulse />)
    fireEvent.click(key('Groove'))
    expect(screen.getByRole('slider', { name: 'Groove' })).toHaveAttribute('aria-valuetext', 'Click')
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    expect(screen.getByRole('slider', { name: 'Groove' })).toHaveAttribute('aria-valuetext', 'Rock')
  })

  it('the tuner page stays up, and playing a tone carries on after leaving it', () => {
    vi.useFakeTimers()
    render(<Pulse />)
    fireEvent.click(key('Tune'))
    act(() => { vi.advanceTimersByTime(20000) })
    expect(screen.getByRole('slider', { name: 'Tune' })).toBeInTheDocument() // no return to tempo by itself
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    expect(screen.getByRole('slider', { name: 'Tune' })).toHaveAttribute('aria-valuetext', 'Tone')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(key('Tune')).toHaveAccessibleName('Tune, on')
    vi.useRealTimers()
  })

  it('a tuner left listening is switched off when its page is left', () => {
    render(<Pulse />)
    fireEvent.click(key('Tune'))
    expect(key('Tune')).toHaveAccessibleName('Tune, on')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(key('Tune')).toHaveAccessibleName('Tune, off')
  })

  describe('setups', () => {
    const setup = (n) => screen.getByRole('button', { name: new RegExp(`^Setup ${n}`) })
    const tempo = () => screen.getByRole('slider', { name: 'Tempo' }).getAttribute('aria-valuenow')

    afterEach(() => vi.useRealTimers())

    it('a press recalls a setup and says which', () => {
      render(<Pulse />)
      fireEvent.pointerDown(setup(2), { button: 0 })
      fireEvent.pointerUp(setup(2))
      expect(tempo()).toBe('96')
      expect(screen.getByRole('status')).toHaveTextContent('Funk groove')
      expect(screen.getByRole('status')).toHaveTextContent('Setup 2 · Funk · 96')
      expect(setup(2)).toHaveAccessibleName('Setup 2, in use')
    })

    it('holding stores the current settings, and they come back after a reload', () => {
      vi.useFakeTimers()
      const { unmount } = render(<Pulse />)
      fireEvent.keyDown(window, { key: 'ArrowUp', shiftKey: true }) // 130
      fireEvent.pointerDown(setup(4), { button: 0 })
      act(() => { vi.advanceTimersByTime(700) })
      fireEvent.pointerUp(setup(4))
      expect(tempo()).toBe('130') // storing does not recall what was there before
      expect(screen.getByRole('status')).toHaveTextContent('Stored in 4')
      expect(setup(4)).toHaveAccessibleName('Setup 4, in use')
      unmount()

      render(<Pulse />)
      fireEvent.pointerDown(setup(1), { button: 0 })
      fireEvent.pointerUp(setup(1))
      expect(tempo()).toBe('104')
      fireEvent.pointerDown(setup(4), { button: 0 })
      fireEvent.pointerUp(setup(4))
      expect(tempo()).toBe('130')
    })

    it('a press that slides off the button does nothing', () => {
      render(<Pulse />)
      fireEvent.pointerDown(setup(3), { button: 0 })
      fireEvent.pointerLeave(setup(3))
      fireEvent.pointerUp(setup(3))
      expect(tempo()).toBe('120')
    })

    it('changing anything after a recall puts its lamp out', () => {
      render(<Pulse />)
      fireEvent.pointerDown(setup(1), { button: 0 })
      fireEvent.pointerUp(setup(1))
      expect(setup(1)).toHaveAccessibleName('Setup 1, in use')
      fireEvent.keyDown(window, { key: 'ArrowUp' })
      expect(setup(1)).toHaveAccessibleName('Setup 1')
    })

    it('works from the keyboard: Shift and a number recalls, held it stores', () => {
      vi.useFakeTimers()
      render(<Pulse />)
      fireEvent.keyDown(window, { code: 'Digit3', key: '#', shiftKey: true })
      fireEvent.keyUp(window, { code: 'Digit3', key: '#', shiftKey: true })
      expect(tempo()).toBe('132')
      fireEvent.keyDown(window, { key: 'ArrowDown' }) // 131
      fireEvent.keyDown(window, { code: 'Digit5', key: '%', shiftKey: true })
      act(() => { vi.advanceTimersByTime(700) })
      fireEvent.keyUp(window, { code: 'Digit5', key: '%', shiftKey: true })
      expect(tempo()).toBe('131')
      expect(setup(5)).toHaveAccessibleName('Setup 5, in use')
    })

    it('a focused button stores with Shift and Enter, for those who cannot hold', () => {
      render(<Pulse />)
      fireEvent.keyDown(setup(2), { key: 'Enter', shiftKey: true })
      expect(setup(2)).toHaveAccessibleName('Setup 2, in use')
      expect(tempo()).toBe('120')
    })
  })

  it('Divide can move the click off the beat', () => {
    render(<Pulse />)
    fireEvent.click(key('Divide'))
    fireEvent.click(screen.getByRole('tab', { name: 'Shift' }))
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    expect(screen.getByRole('slider', { name: 'Divide' })).toHaveAttribute('aria-valuetext', 'The and')
    expect(screen.getByRole('status')).toHaveTextContent('click on the and')
  })

  it('tapping a bar of the gap cycle silences it', () => {
    render(<Pulse />)
    fireEvent.click(key('Gap'))
    fireEvent.click(screen.getByRole('button', { name: /^Bar 1 of the cycle: with click/ }))
    expect(screen.getByRole('button', { name: /^Bar 1 of the cycle: silent/ })).toBeInTheDocument()
  })

  it('tapping a beat changes its level and is remembered', () => {
    const { unmount } = render(<Pulse />)
    fireEvent.click(screen.getByRole('button', { name: /^Beat 2, normal/ }))
    expect(screen.getByRole('button', { name: /^Beat 2, accented/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Beat 2, accented/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Beat 2, silent/ }))
    expect(screen.getByRole('button', { name: /^Beat 2, a ghost note/ })).toBeInTheDocument()
    unmount()
    render(<Pulse />)
    expect(screen.getByRole('button', { name: /^Beat 2, a ghost note/ })).toBeInTheDocument()
  })
})
