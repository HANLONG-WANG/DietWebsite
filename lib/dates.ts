export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export const addDays = (date: string, n: number) =>
  new Date(Date.parse(date + "T12:00:00Z") + n * 86400000)
    .toISOString()
    .slice(0, 10);
export const distance = (a: string, b: string) =>
  (Date.parse(b) - Date.parse(a)) / 86400000;
export const monday = (date: string) =>
  addDays(date, -((new Date(date + "T12:00Z").getUTCDay() + 6) % 7));
