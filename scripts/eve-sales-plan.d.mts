export type SalesInputs = {
  target: number
  price: number
  months: number
  weeklyHours: number
  hoursPerJob: number
}
export function planSales(data: SalesInputs): {
  target: number
  price: number
  months: number
  jobs: number
  sales: number
  totalHours: number
  availableHours: number
  spareHours: number
  jobsPerMonth: number
}
