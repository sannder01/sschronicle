/** Russian plural: plural(5, ['задача', 'задачи', 'задач']) -> 'задач'. */
export function plural(n, [one, few, many]) {
  const a = Math.abs(n) % 100,
    b = a % 10
  if (a > 10 && a < 20) return many
  if (b > 1 && b < 5) return few
  if (b === 1) return one
  return many
}
