# Flowchart — thai-tts (v1.0.0)

> อัปเดตทุกครั้งที่แก้ `index.html` ให้ตรงกับโค้ดจริง

## การทำงานหลัก

```mermaid
flowchart TD
  A["เปิด index.html"] --> B["โหลดค่าที่จำไว้จาก localStorage<br/>ข้อความ / เสียง / ความเร็ว"]
  B --> C{"มี speechSynthesis<br/>และ SpeechSynthesisUtterance?"}
  C -- ไม่มี --> C1["ปิดปุ่มพูด + แจ้งว่าเบราว์เซอร์ไม่รองรับ"]
  C -- มี --> D["loadVoices: getVoices แล้วกรองเฉพาะเสียงไทย<br/>ฟัง voiceschanged"]
  D --> E{"พบเสียงไทยภายใน 1.2 วินาที?"}
  E -- พบ --> F["ใส่ในรายการเสียง พร้อมป้าย ในเครื่อง / ออนไลน์<br/>เลือกเสียงที่จำไว้ หรือเสียงไทยตัวแรก"]
  E -- ไม่พบ --> G["แสดงกล่องวิธีเพิ่มเสียงไทย<br/>ใช้โหมดอัตโนมัติ lang = th-TH"]
  F --> H["ผู้ใช้กด พูด หรือ Ctrl+Enter"]
  G --> H
  H --> I{"ข้อความว่าง?"}
  I -- ว่าง --> I1["แจ้ง กรุณาพิมพ์ข้อความก่อน"]
  I -- ไม่ว่าง --> J["chunk: แบ่งตามบรรทัด → ช่องว่าง<br/>→ คำ (Intl.Segmenter) → ตัดตามความยาว<br/>ชิ้นละไม่เกิน 140 ตัวอักษร"]
  J --> K{"กำลังพูดอยู่?"}
  K -- ใช่ --> K1["cancel แล้วรอ 60 ms"]
  K -- ไม่ --> L["สร้าง Utterance ทีละชิ้น<br/>lang / voice / rate แล้ว speak ทั้งคิว"]
  K1 --> L
  L --> M["onstart: อัปเดตแถบความคืบหน้า<br/>และข้อความ ส่วนที่ x/n"]
  M --> N{"ผลลัพธ์"}
  N -- "ชิ้นสุดท้ายจบ" --> O["พูดจบแล้ว"]
  N -- "กดหยุด / Esc" --> P["cancel → หยุดแล้ว"]
  N -- "onerror" --> Q["cancel ทั้งคิว → แสดงข้อผิดพลาดภาษาไทย"]
  A -.-> R["pagehide → cancel<br/>ไม่ให้พูดค้างหลังออกจากหน้า"]
```

## ส่วนประกอบในโค้ด (`index.html`)

```mermaid
flowchart LR
  subgraph UI["UI (HTML/CSS Liquid Glass)"]
    T["#txt ข้อความ"]
    V["#voice เสียง"]
    R["#rate ความเร็ว"]
    BS["#speak / #stop / #clear"]
    ST["#msg + #prog สถานะ"]
    NT["#note วิธีเพิ่มเสียงไทย"]
  end
  subgraph JS["Script"]
    CH["chunk / pack / splitLong / hardCut"]
    LV["loadVoices"]
    SP["speak / stop / finish"]
    SV["save → localStorage thai-tts:v1"]
  end
  WS["Web Speech API<br/>speechSynthesis"]
  T --> SP
  V --> SP
  R --> SP
  BS --> SP
  SP --> CH
  SP --> WS
  WS --> LV
  LV --> V
  LV --> NT
  SP --> ST
  T --> SV
  V --> SV
  R --> SV
```
