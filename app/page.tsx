"use client";

import { useEffect, useRef, useState } from "react";
import { ConfigProvider, Modal, message } from "antd";
import { ArrowDownUp, CircleHelp, MousePointerClick, RotateCcw, Share2, X } from "lucide-react";
import { motion, MotionConfig } from "motion/react";
import { decodePair, distance, encodePair, format, type Pair, type Place, type Point } from "../lib/geo";
import { places } from "../lib/places";
import PlaceInput from "./PlaceInput";
import MapView from "./Map";

function Plane({ logo = false }: { logo?: boolean }) {
  return <svg viewBox="0 0 40 40" width={40} height={40} aria-hidden="true">
    {logo && <rect width="40" height="40" rx="12" fill="#265dff" />}
    <path d="M7 19 32 8l-9 25-5-10z" fill={logo ? "white" : "#376fff"} />
    <path d="m18 23 14-15-17 14 1 7z" fill={logo ? "#aacaff" : "#9ebfff"} />
    <path d="m18 23-2 6 4-3z" fill={logo ? "#eaf1ff" : "#1947cc"} />
  </svg>;
}

function Flight() {
  return <div className="flight" aria-hidden="true">
    <svg viewBox="0 0 170 110" width="170" height="110" fill="none">
      <path fill="#fff" opacity=".76" d="M78 31H28c0-6 4-9 10-8a12 12 0 0 1 23 0c6-4 15-1 17 8ZM170 85h-58c1-9 8-13 16-11a16 16 0 0 1 31 1c8-5 11 0 11 10Z" />
      <path d="M1 117C18 94 85 105 86 74 87 47 48 65 69 78 84 88 109 67 120 47"
        stroke="#6893ff" strokeWidth="1.8" strokeDasharray="4 5" strokeLinecap="round" />
    </svg>
    <Plane />
  </div>;
}

export default function Home() {
  const [pair, setPair] = useState<Pair>([places[0], places[1]]);
  const [pick, setPick] = useState<0 | 1 | null>(null);
  const [candidate, setCandidate] = useState<Point | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [help, setHelp] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const [notice, context] = message.useMessage();
  const [a, b] = pair;
  const result = a && b ? format(distance(a, b)) : null;
  const resultText = result ? result.number + " " + result.unit : "";

  useEffect(() => {
    const load = () => {
      const shared = decodePair(location.hash);
      if (shared) setPair(shared);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setPick(null); setCandidate(null); setExpanded(false); }
    };
    load();
    window.addEventListener("hashchange", load);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("hashchange", load);
      window.removeEventListener("keydown", escape);
    };
  }, []);

  function update(next: Pair) {
    setPair(next);
    setPick(null);
    setCandidate(null);
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  }

  function change(index: 0 | 1, place: Place | null) {
    update(index ? [a, place] : [place, b]);
  }

  function choose(index: 0 | 1, point: Point) {
    change(index, {
      lat: point.lat, lng: point.lng, picked: true,
      name: point.lat.toFixed(5) + ", " + point.lng.toFixed(5)
    });
  }

  async function share() {
    if (!a || !b) return;
    const link = location.origin + location.pathname + "#" + encodePair(a, b);
    try {
      await navigator.clipboard.writeText(link);
      notice.success("Đã sao chép liên kết");
    } catch {
      Modal.info({
        title: "Sao chép liên kết", content: <input className="w-full" readOnly
          onFocus={e => e.target.select()} value={link} />, okText: "Đóng"
      });
    }
  }

  return <ConfigProvider theme={{
    token: {
      colorPrimary: "#265dff", borderRadius: 12,
      fontFamily: "'Plus Jakarta Sans Variable', sans-serif"
    }
  }}>
    <MotionConfig reducedMotion="user">
      {context}
      <main className="relative h-dvh w-full overflow-hidden">
        <MapView pair={pair} result={resultText} panel={panel} expanded={expanded}
          onExpand={() => setExpanded(!expanded)}
          onClick={point => {
            if (pick !== null) choose(pick, point);
            else if (!a || !b) choose(!a ? 0 : 1, point);
            else setCandidate(point);
          }} />
        <motion.section className="panel" ref={panel} hidden={expanded} aria-label="Đo khoảng cách"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.28 }}>
          <header className="flex items-center gap-3">
            <Plane logo />
            <h1 className="flex-1">Khoản cách</h1>
            <button onClick={() => setHelp(true)} aria-label="Hướng dẫn" className="help"><CircleHelp size={21} /></button>
          </header>
          <div className="fields relative">
            {([0, 1] as const).map(i => <PlaceInput key={i} index={i} value={pair[i]}
              onChange={place => change(i, place)} onPick={() => { setCandidate(null); setPick(i); }} />)}
            <button className="swap" onClick={() => update([b, a])} aria-label="Đổi điểm đi và điểm đến"
              title="Đổi điểm đi và điểm đến"><ArrowDownUp size={18} /></button>
          </div>
          <div className="result relative overflow-hidden" aria-live="polite">
            <Flight />
            <p className="relative">Khoảng cách đường chim bay</p>
            <motion.div key={resultText} className="number relative" initial={{ y: 5, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}>{result?.number ?? "—"} <span>{result?.unit || "km"}</span></motion.div>
          </div>
          <div className="actions flex gap-3">
            <button className="share flex flex-1 items-center justify-center gap-2.5" disabled={!result} onClick={share}>
              <Share2 size={18} />Chia sẻ
            </button>
            <button aria-label="Xóa cả hai điểm" title="Xóa cả hai điểm" className="reset"
              onClick={() => update([null, null])}><RotateCcw size={19} /></button>
          </div>
        </motion.section>
        <div className={"hint flex items-center gap-2 " + (candidate || pick !== null ? "choosing" : "")}>
          {candidate ? <>
            <button onClick={() => choose(0, candidate)}>Đặt điểm đi</button>
            <button onClick={() => choose(1, candidate)}>Đặt điểm đến</button>
          </> : <><MousePointerClick size={17} />
            {pick !== null ? "Chọn điểm " + (pick ? "đến" : "đi") + " trên bản đồ" : "Nhấn vào bản đồ để chọn điểm"}</>}
          {(candidate || pick !== null) && <button aria-label="Hủy" onClick={() => { setPick(null); setCandidate(null); }}><X size={16} /></button>}
        </div>
        <Modal title="Đo khoảng cách đường chim bay" open={help} onCancel={() => setHelp(false)} footer={null} centered>
          <div className="space-y-3 py-3 text-slate-600">
            <p>Nhập tên địa điểm và chọn một gợi ý cho mỗi ô. Bạn cũng có thể nhập tọa độ theo dạng vĩ độ, kinh độ hoặc nhấn trực tiếp trên bản đồ.</p>
            <p>Đường nối hai điểm A và B thể hiện khoảng cách ngắn nhất trên bề mặt Trái Đất theo mô hình hình cầu. Quãng đường đi thực tế có thể dài hơn.</p>
            <p>Nhấn Chia sẻ để sao chép liên kết chứa tên và tọa độ của cả hai điểm.</p>
            <p className="text-xs">Tìm kiếm qua Photon · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors</p>
          </div>
        </Modal>
      </main>
    </MotionConfig>
  </ConfigProvider>;
}
