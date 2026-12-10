import { apiClient } from "@/api/axios";
import type { ApiResponse } from "@/types/common.types";

import type { DoctorDTO, SpecialtyDTO } from "@/types";

export interface ChatResponse {
  recognized_text?: string;
  booking_recommendation?: {
    status: "suggested" | "no_specialty" | "no_doctors" | "unavailable";
    message: string;
    specialty: Pick<SpecialtyDTO, "id" | "name" | "iconUrl"> | null;
    doctors: DoctorDTO[];
  } | null;
  conversation_id: string;
  status: string;
  message: string;
  symptoms: string[];
  finished: boolean;
  llm_used: boolean;
  warning?: string | null;
  triage?: {
    intent: 'medical_question' | 'hospital_info' | 'patient_record' | 'symptoms' | 'appointment' | 'other';
    urgency: 'emergency' | 'urgent' | 'routine' | 'unknown';
    symptoms: string[];
    reason: string;
    recommended_action: string;
    suggested_department: string | null;
    triage_source: string;
  } | null;
  department_triage?: {
    suggested_department: string | null;
    score: number;
    status: "suggested" | "ambiguous" | "insufficient_evidence" | "emergency" | "urgent" | "routine" | "unknown";
    departments: { department: string; score: number; diseases: string[] }[];
  } | null;
}

export const aiChatApi = {
  async upload(file: File): Promise<{id: string; status: string}> {
    const form = new FormData(); form.append('file', file);
    const { data } = await apiClient.post<ApiResponse<{id: string; status: string}>>('/ai/chat/upload', form, { headers: { 'Content-Type': 'multipart/form-data' } });
    if (!data.data) throw new Error('Không nhận được mã tệp.');
    return data.data;
  },

  async send(message: string, conversationId: string, documentIds: string[] = []): Promise<ChatResponse> {
    const { data } = await apiClient.post<ApiResponse<ChatResponse>>(
      "/ai/chat",
      {
        message,
        conversation_id: conversationId,
        document_ids: documentIds,
      },
      { timeout: 75000 },
    );
    if (!data.data) throw new Error("Phản hồi của trợ lý không hợp lệ.");
    return data.data;
  },
  async voice(file: File, conversationId: string): Promise<ChatResponse> {
    const form = new FormData();
    form.append("file", file, file.name || "recording.wav");
    form.append("conversation_id", conversationId);
    const { data } = await apiClient.post<ApiResponse<ChatResponse>>("/ai/chat/voice", form, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 300000,
    });
    if (!data.data) throw new Error("Không nhận được phản hồi từ trợ lý.");
    return data.data;
  },
  async reset(conversationId: string): Promise<void> {
    await apiClient.delete(`/ai/chat/${encodeURIComponent(conversationId)}`, {
      timeout: 75000,
    });
  },
};
