// Money and workload are calculated outside the language model.
// Fees, costs and cleared payments are separate from gross sales.
export function planSales({ target, price, months, weeklyHours, hoursPerJob }) {
  for (const value of [target, price, months]) {
    if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError('目標額・単価・期間は正の整数で入力してください。')
  }
  for (const value of [weeklyHours, hoursPerJob]) {
    if (!Number.isFinite(value) || value <= 0) throw new RangeError('作業時間を入力してください。')
  }
  if (target < 1000 || target > 10_000_000_000) throw new RangeError('目標額は1,000円から100億円までで入力してください。')
  if (weeklyHours > 168) throw new RangeError('週の稼働時間が168時間を超えています。')
  const jobs = Math.ceil(target / price)
  const sales = price * jobs
  const totalHours = jobs * hoursPerJob
  const availableHours = weeklyHours * (months / 12) * 52
  if (!Number.isSafeInteger(sales) || !Number.isFinite(totalHours) || !Number.isFinite(availableHours)) throw new RangeError('計算できる範囲を超えました。')
  return {
    target, price, months, jobs, sales, totalHours, availableHours,
    spareHours: availableHours - totalHours,
    jobsPerMonth: jobs / months
  }
}
