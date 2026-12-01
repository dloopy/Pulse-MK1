import { render, screen, fireEvent } from '@testing-library/react'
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
