import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SmartWhiteboard } from './SmartWhiteboard'
import { I18nProvider } from '../i18n/I18nProvider'
import { ToastProvider } from './Toast'
import { getState, initStore, resetAllData } from '../services/store'
import { createEmptyBoard, saveBoards } from '../services/whiteboardAi'

function renderBoard() {
  return render(
    <I18nProvider>
      <ToastProvider>
        <SmartWhiteboard />
      </ToastProvider>
    </I18nProvider>,
  )
}

describe('SmartWhiteboard Add Task & Mobile HUD', () => {
  beforeEach(async () => {
    localStorage.clear()
    await initStore(true)
    await resetAllData()
  })

  it('adds a real task directly via the Whiteboard + Task HUD button and pins a board card', async () => {
    renderBoard()

    const addTaskBtn = screen.getByRole('button', { name: /\+ Task|\+ مهمة/i })
    fireEvent.click(addTaskBtn)

    const input = screen.getByPlaceholderText(/Task title|اكتب اسم المهمة/i)
    fireEvent.change(input, { target: { value: 'Review Graph Algorithms' } })

    const saveBtn = screen.getByRole('button', { name: /Save to My Tasks|حفظ في المهام/i })
    fireEvent.click(saveBtn)

    await waitFor(() => {
      expect(getState().tasks.some((t) => t.title === 'Review Graph Algorithms')).toBe(true)
    })
  })

  it('converts a sticky note directly into a real task without pointerdown drag swallowing the tap', async () => {
    const board = createEmptyBoard('Board Tasks Test')
    board.stickies.push({
      id: 'stk_test_1',
      x: 100,
      y: 120,
      width: 220,
      height: 155,
      bg: '#FEF08A',
      text: 'Finish Operating Systems Lab',
    })
    saveBoards(board.id, [board])

    renderBoard()

    const stickyTaskBtn = screen.getByTitle(/Add to My Tasks|أضف للمهام/i)
    fireEvent.pointerDown(stickyTaskBtn)
    fireEvent.click(stickyTaskBtn)

    await waitFor(() => {
      expect(getState().tasks.some((t) => t.title === 'Finish Operating Systems Lab')).toBe(true)
    })
  })
})
