import { NextRequest } from "next/server";
import { suggestCities } from "@/lib/cities";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function GET(request: NextRequest) {
  try {
    const q = new URL(request.url).searchParams.get("q") || "";
    const apiKey = process.env.YANDEX_MAPS_API_KEY;

    if (apiKey && q.trim().length >= 2) {
      try {
        const url = `https://geocode-maps.yandex.ru/1.x/?apikey=${apiKey}&format=json&results=8&lang=ru_RU&geocode=${encodeURIComponent(q)}`;
        const res = await fetch(url, { next: { revalidate: 3600 } });
        if (res.ok) {
          const data = await res.json();
          const members = data?.response?.GeoObjectCollection?.featureMember || [];
          const cities = members
            .map((m: { GeoObject?: { name?: string; metaDataProperty?: { GeocoderMetaData?: { Address?: { Components?: Array<{ kind: string; name: string }> } } } } }) => {
              const comps = m.GeoObject?.metaDataProperty?.GeocoderMetaData?.Address?.Components || [];
              const locality = comps.find((c) => c.kind === "locality")?.name;
              return locality || m.GeoObject?.name;
            })
            .filter(Boolean) as string[];
          const unique = [...new Set(cities)].slice(0, 8);
          if (unique.length) return apiSuccess(unique);
        }
      } catch {
        /* fallback below */
      }
    }

    return apiSuccess(suggestCities(q));
  } catch (error) {
    return handleApiError(error);
  }
}
