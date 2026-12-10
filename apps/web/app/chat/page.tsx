import type { Metadata } from "next";

import { FreeChatView } from "@/components/central/free-chat-view";

export const metadata: Metadata = {
  title: "แชทการตลาดฟรี · TrendRail",
  description:
    "ถามเทรนด์การตลาดไทยโดยไม่ต้องเข้าสู่ระบบ ตอบจากแหล่งข่าวที่ตรวจสอบได้พร้อมใบเสร็จแหล่งอ้างอิงทุกคำตอบ",
};

export default function ChatPage() {
  return <FreeChatView />;
}
