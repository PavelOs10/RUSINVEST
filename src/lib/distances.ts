const CITY_COORDS: Record<string, [number, number]> = {
  Москва: [55.7558, 37.6173],
  "Санкт-Петербург": [59.9343, 30.3351],
  Новороссийск: [44.7235, 37.7686],
  Краснодар: [45.0355, 38.9753],
  "Ростов-на-Дону": [47.2357, 39.7015],
  Ростов: [47.2357, 39.7015],
  Воронеж: [51.6720, 39.1843],
  Волгоград: [48.7080, 44.5133],
  Владивосток: [43.1155, 131.8855],
  Екатеринбург: [56.8389, 60.6057],
  Казань: [55.7887, 49.1221],
  Самара: [53.1959, 50.1002],
  "Нижний Новгород": [56.2965, 43.9361],
  Челябинск: [55.1644, 61.4368],
  Тюмень: [57.1522, 65.5272],
  Липецк: [52.6031, 39.5708],
  Тула: [54.1961, 37.6182],
  Белгород: [50.5956, 36.5873],
  Сочи: [43.6028, 39.7342],
  Ставрополь: [45.0428, 41.9734],
  Архангельск: [64.5399, 40.5158],
  Домодедово: [55.4368, 37.7665],
  Чехов: [55.1477, 37.4773],
  Жемчужный: [45.0355, 38.9753],
  Курганинск: [44.8872, 40.5912],
  Краснодарский: [45.0355, 38.9753],
};

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateCityDistance(cityA: string, cityB: string) {
  if (!cityA || !cityB || cityA === cityB) return 0;
  const a = CITY_COORDS[cityA.trim()];
  const b = CITY_COORDS[cityB.trim()];
  if (!a || !b) {
    const hash = Math.abs(cityA.localeCompare(cityB)) * 47 + 120;
    return Math.min(hash, 2500);
  }
  return Math.round(haversineKm(a[0], a[1], b[0], b[1]) * 1.15);
}
