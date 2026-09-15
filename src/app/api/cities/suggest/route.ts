import { NextRequest } from "next/server";
import { suggestCities, formatCityWithRegion } from "@/lib/cities";
import { suggestAddresses, getGeocoderKey, formatCitySuggestion } from "@/lib/yandex";
import { suggestDaDataCities } from "@/lib/dadata";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function GET(request: NextRequest) {
  try {
    const q = new URL(request.url).searchParams.get("q") || "";
    const merged: string[] = [];
    const seen = new Set<string>();

    function add(label: string) {
      const v = formatCityWithRegion(label);
      if (!v || seen.has(v)) return;
      seen.add(v);
      merged.push(v);
    }

    for (const c of suggestCities(q, 10)) add(c);

    const remote = await Promise.all([
      suggestDaDataCities(q, 8).catch(() => [] as string[]),
      getGeocoderKey() && q.trim().length >= 2
        ? suggestAddresses(q, { results: 12, localityOnly: true })
            .then((points) =>
              points
                .map((p) => formatCityWithRegion(formatCitySuggestion(p), p.province))
                .filter(Boolean)
            )
            .catch(() => [] as string[])
        : Promise.resolve([] as string[]),
    ]);
    for (const label of remote.flat()) add(label);

    const needle = q.trim().toLowerCase();
    merged.sort((a, b) => {
      const ac = a.split(",")[0].trim().toLowerCase();
      const bc = b.split(",")[0].trim().toLowerCase();
      const rank = (name: string) => (name === needle ? 0 : name.startsWith(needle) ? 1 : 2);
      return rank(ac) - rank(bc) || ac.localeCompare(bc, "ru");
    });

    return apiSuccess(merged.slice(0, 10));
  } catch (error) {
    return handleApiError(error);
  }
}
