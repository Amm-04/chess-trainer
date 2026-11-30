import { Chess } from 'chess.js'
import { expect, test } from 'vitest'

test('chess.js import works', () => {
  expect(new Chess().moves().length).toBe(20)
})
