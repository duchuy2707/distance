import { AutoComplete } from "antd";
import { LoaderCircle, MapPin, MousePointer2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { coordinates, normalize, places, search } from "../lib/places";
import type { Place } from "../lib/geo";
import { inCity } from "../lib/city";

type Props = {
  index: 0 | 1;
  value: Place | null;
  onChange: (place: Place | null) => void;
  onPick: () => void;
};

export default function PlaceInput({ index, value, onChange, onPick }: Props) {
  const label = index === 0 ? "Điểm đi" : "Điểm đến";
  const [draft, setDraft] = useState<string | null>(null);
  const [remote, setRemote] = useState<{ query: string; items: Place[]; error?: boolean }>();
  const query = draft?.trim() ?? "";
  const point = coordinates(query);
  const outside = point && !inCity(point);
  const lookup = !point && query.length >= 3 ? query : "";
  useEffect(() => {
    if (!lookup) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const items = await search(lookup, AbortSignal.any([controller.signal, AbortSignal.timeout(7000)]));
        if (!controller.signal.aborted) setRemote({ query: lookup, items });
      } catch {
        if (!controller.signal.aborted) setRemote({ query: lookup, items: [], error: true });
      }
    }, 450);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [lookup]);

  const current = lookup && remote?.query === lookup ? remote : undefined;
  const loading = lookup && !current;
  const local = places.filter(p => normalize(p.name).includes(normalize(query)));
  const options: Place[] = outside ? [] : point ? [point] : [...local, ...(current?.items ?? [])]
    .filter((p, i, all) => all.findIndex(other => p.lat === other.lat && p.lng === other.lng) === i)
    .slice(0, query ? 7 : 5);

  return (
    <div className="field">
      <span className={"letter " + (index ? "end" : "")}>{index ? "B" : "A"}</span>
      <label htmlFor={"place-" + index}>{label}</label>
      <div className="field-input" title={draft ?? value?.name}>
        <AutoComplete
          id={"place-" + index}
          className="place-search"
          styles={{ root: { outline: "none" }, content: { marginInlineEnd: 0 } }}
          defaultActiveFirstOption={Boolean(query && options.length)}
          classNames={{ popup: { root: "suggestions" } }}
          placeholder="Tìm trong TP.HCM"
          variant="borderless"
          value={draft ?? value?.name ?? ""}
          onChange={setDraft}
          onFocus={event => { if (event.target instanceof HTMLInputElement) event.target.select(); }}
          onBlur={() => setDraft(null)}
          onSelect={key => {
            setDraft(null);
            if (key === "pick") onPick();
            else onChange(options[Number(key)]);
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          }}
          virtual={false}
          options={[
            ...options.map((place, i) => ({
              value: String(i),
              label: <div className="flex items-center gap-3">
                <MapPin size={17} className="shrink-0 text-slate-500" />
                <div className="min-w-0">
                  <div className="truncate font-semibold">{place.name}</div>
                  {place.address && <div className="truncate text-xs text-slate-500">{place.address}</div>}
                </div>
              </div>,
            })),
            ...(!options.length ? [{
              value: "status", disabled: true,
              label: outside ? "Tọa độ nằm ngoài TP.HCM" :
                loading ? "Đang tìm kiếm…" : current?.error ? "Không kết nối được dịch vụ tìm kiếm" :
                query.length < 3 ? "Nhập từ 3 ký tự để tìm thêm" : "Không tìm thấy trong TP.HCM",
            }] : []),
            { value: "pick", label: <span className="flex items-center gap-3 font-semibold text-blue-600">
              <MousePointer2 size={17} />Chọn trên bản đồ</span> },
          ]}
        />
      </div>
      {loading ? <LoaderCircle size={16} className="field-loader animate-spin text-slate-500" /> :
        (value || draft) && <button className="clear" aria-label={"Xóa " + label.toLowerCase()}
          onClick={() => { setDraft(null); onChange(null); }}><X size={16} /></button>}
    </div>
  );
}
