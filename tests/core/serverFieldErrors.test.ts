import { describe, expect, it } from 'vitest'
import { ServerFieldErrors, valueAtPath } from '../../src/errors/serverFieldErrors'

describe('ServerFieldErrors', () => {
  const taken = 'Таке значення вже використовується.'

  function form(values: Record<string, unknown>) {
    const errors: Record<string, string | undefined> = {}
    const kept = new ServerFieldErrors((path) => valueAtPath(values, path))
    const setFieldError = (path: string, text: string) => {
      errors[path] = text
    }
    return { values, errors, kept, setFieldError }
  }

  it('brings the backend error back when another field is checked and clears it', () => {
    const f = form({ name: 'Польща', surcharge: '0' })
    f.kept.remember({ name: taken })
    f.errors.name = taken

    // Поле суми втратило фокус: схема перевірила форму й зняла помилку з назви.
    f.values.surcharge = '5'
    f.errors.name = undefined
    f.kept.restore(f.errors, f.setFieldError)

    expect(f.errors.name).toBe(taken)
  })

  it('lets the error go once its own field is changed', () => {
    const f = form({ name: 'Польща' })
    f.kept.remember({ name: taken })

    f.values.name = 'Німеччина'
    f.errors.name = undefined
    f.kept.restore(f.errors, f.setFieldError)
    // Повернули стару назву — бек скаже своє при наступному сабміті, а не ми з памʼяті.
    f.values.name = 'Польща'
    f.kept.restore(f.errors, f.setFieldError)

    expect(f.errors.name).toBeUndefined()
  })

  it('forgets everything on a new submit', () => {
    const f = form({ name: 'Польща' })
    f.kept.remember({ name: taken })
    f.kept.clear()
    f.kept.restore(f.errors, f.setFieldError)

    expect(f.errors.name).toBeUndefined()
  })

  it('reads nested form paths', () => {
    expect(valueAtPath({ parts: [{ rate: '10' }, { rate: '12.5' }] }, 'parts[1].rate')).toBe('12.5')
    expect(valueAtPath({ parts: [] }, 'parts[3].rate')).toBeUndefined()
  })
})
