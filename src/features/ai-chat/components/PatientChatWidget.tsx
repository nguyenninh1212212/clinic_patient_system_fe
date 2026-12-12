import { useEffect, useRef, useState } from "react";
import axios from "axios";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Fab,
  IconButton,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import ChatOutlinedIcon from "@mui/icons-material/ChatOutlined";
import CloseIcon from "@mui/icons-material/Close";
import SendIcon from "@mui/icons-material/Send";
import MicIcon from "@mui/icons-material/Mic";
import StopIcon from "@mui/icons-material/Stop";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import { aiChatApi, type ChatResponse } from "@/api/endpoints/ai-chat.api";
import { useAppDispatch } from "@/store";
import { ChatDoctorRecommendations } from "./ChatDoctorRecommendations";
import { setSelectedDoctorForBooking } from "@/store/slices/profileSlice";
import type { DoctorDTO } from "@/types";
import { setCurrentTab, showRealtimeToast } from "@/store/slices/uiSlice";
import { recordingToWav } from "../audio-utils";

type Message = {
  role: "user" | "assistant";
  text: string;
  response?: ChatResponse;
};
const welcome: Message = {
  role: "assistant",
  text: "Xin chào! Tôi có thể tư vấn dịch vụ, giờ làm việc, thông tin bác sĩ và các khung giờ khám còn trống. Bạn cũng có thể hỏi về sức khỏe hoặc hồ sơ khám của mình.",
};

const suggestedQuestions = [
  "Phòng khám có dịch vụ nào?",
  "Giờ làm việc của phòng khám?",
  "Có những bác sĩ và chuyên khoa nào?",
  "Lịch khám nào còn trống trong 14 ngày tới?",
];

function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (typeof message === "string") return message;
  }
  return "Chưa nhận được phản hồi từ trợ lý. Vui lòng kiểm tra kết nối và thử lại.";
}

export function PatientChatWidget() {
  const dispatch = useAppDispatch();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([welcome]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const conversationId = useRef<string | undefined>(undefined);
  const busy = useRef(false);
  const mounted = useRef(true);
  const end = useRef<HTMLDivElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const audioChunks = useRef<Blob[]>([]);
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (recorder.current?.state === "recording") recorder.current.stop();
    };
  }, []);
  useEffect(() => {
    if (open)
      end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, pending, open]);

  async function send(messageText = draft, voiceFile?: File) {
    const text = messageText.trim();
    if ((!text && !voiceFile) || text.length > 2000 || busy.current || finished) return;
    busy.current = true;
    setPending(true);
    setError(null);
    setDraft("");
    setMessages((previous) => [...previous, { role: "user", text: voiceFile ? "Đang gửi bản ghi âm…" : text }]);
    try {
      conversationId.current ??= crypto.randomUUID();
      const response = voiceFile
        ? await aiChatApi.voice(voiceFile, conversationId.current)
        : await aiChatApi.send(text, conversationId.current);
      if (!mounted.current) return;
      setMessages((previous) => {
        const next = [...previous];
        if (voiceFile && response.recognized_text) next[next.length - 1] = { role: "user", text: response.recognized_text };
        return [...next, { role: "assistant", text: response.message, response }];
      });
      setFinished(
        response.finished || response.status === "emergency",
      );
      if (response.booking_recommendation) {
        dispatch(
          showRealtimeToast({
            title: "Đã có kết quả tư vấn khoa khám",
            message: response.booking_recommendation.message,
            type: "SYSTEM",
          }),
        );
      } else if (response.finished && response.status !== "emergency") {
        dispatch(
          showRealtimeToast({
            title: "Đã hoàn tất tư vấn",
            message:
              "Kết quả đã có trong khung chat. Vui lòng xem hướng dẫn về khoa khám.",
            type: "SYSTEM",
          }),
        );
      }
    } catch (error) {
      if (!mounted.current) return;
      setError(errorMessage(error));
      if (text) setDraft(text);
      // Keep the failed turn in the composer so the patient can retry or edit it.
      setMessages((previous) => previous.slice(0, -1));
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  }

  async function toggleRecording() {
    if (busy.current || pending || finished) return;
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Trình duyệt này không hỗ trợ ghi âm. Vui lòng nhập nội dung bằng bàn phím.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      audioChunks.current = [];
      mediaRecorder.ondataavailable = (event) => { if (event.data.size) audioChunks.current.push(event.data); };
      mediaRecorder.onstop = async () => {
        if (mounted.current) setRecording(false);
        stream.getTracks().forEach((track) => track.stop());
        recorder.current = null;
        if (!audioChunks.current.length || !mounted.current) return;
        setPending(true);
        setError(null);
        try {
          const wav = await recordingToWav(new Blob(audioChunks.current, { type: mediaRecorder.mimeType }));
          await send("", wav);
        } catch (cause) {
          if (mounted.current) setError(errorMessage(cause));
        } finally {
          if (mounted.current) setPending(false);
        }
      };
      recorder.current = mediaRecorder;
      mediaRecorder.start();
      setRecording(true);
      setError(null);
    } catch {
      setError("Không thể truy cập micro. Hãy cấp quyền ghi âm rồi thử lại.");
    }
  }

  async function reset() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      if (conversationId.current) await aiChatApi.reset(conversationId.current);
      if (!mounted.current) return;
      conversationId.current = undefined;
      setMessages([welcome]);
      setDraft("");
      setFinished(false);
    } catch (error) {
      if (mounted.current) setError(errorMessage(error));
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  }

  function selectDoctor(doctor: DoctorDTO) {
    dispatch(setSelectedDoctorForBooking(doctor));
    dispatch(setCurrentTab("booking"));
    setOpen(false);
    dispatch(
      showRealtimeToast({
        title: "Đã chọn bác sĩ",
        message: `Bạn đã chọn ${doctor.user.fullName} · ${doctor.specialty.name}. Vui lòng chọn hồ sơ, ngày và giờ khám để xác nhận đặt lịch.`,
        type: "APPOINTMENT",
      }),
    );
  }

  return (
    <>
      {!open && (
        <Fab
          color="primary"
          variant="extended"
          onClick={() => setOpen(true)}
          aria-label="Mở trợ lý tìm khoa khám"
          sx={{
            position: "fixed",
            bottom: { xs: 20, sm: 28 },
            right: { xs: 16, sm: 28 },
            zIndex: 1200,
            gap: 1,
          }}
        >
          <ChatOutlinedIcon /> Hỏi trợ lý AI
        </Fab>
      )}
      {open && (
        <Paper
          role="dialog"
          aria-label="Trợ lý sức khỏe AI"
          elevation={12}
          sx={{
            position: "fixed",
            right: { xs: 8, sm: 28 },
            bottom: { xs: 8, sm: 28 },
            width: { xs: "calc(100vw - 16px)", sm: 400 },
            maxWidth: "100%",
            height: "min(650px, calc(100dvh - 24px))",
            zIndex: 1200,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            borderRadius: 3,
          }}
        >
          <Stack
            direction="row"
            spacing={1}
            sx={{
              alignItems: "center",
              p: 2,
              bgcolor: "primary.main",
              color: "primary.contrastText",
            }}
          >
            <ChatOutlinedIcon />
            <Box sx={{ flex: 1 }}>
              <Typography sx={{ fontWeight: 700 }}>
                Trợ lý tư vấn AI
              </Typography>
              <Typography variant="caption">
                Dịch vụ · Giờ làm · Bác sĩ · Lịch khám
              </Typography>
            </Box>
            <Tooltip title="Cuộc trò chuyện mới">
              <span>
                <IconButton
                  color="inherit"
                  disabled={pending}
                  onClick={() => void reset()}
                  aria-label="Bắt đầu cuộc trò chuyện mới"
                >
                  <RestartAltIcon />
                </IconButton>
              </span>
            </Tooltip>
            <IconButton
              color="inherit"
              onClick={() => setOpen(false)}
              aria-label="Thu gọn khung chat"
            >
              <CloseIcon />
            </IconButton>
          </Stack>
          <Box
            sx={{
              px: 2,
              py: 1,
              bgcolor: "grey.50",
              borderBottom: 1,
              borderColor: "divider",
            }}
          >
            <Typography variant="caption" color="text.secondary">
              Gợi ý khoa khám chỉ mang tính tham khảo, không thay thế thăm khám.
              Nếu cần cấp cứu, hãy đến cơ sở y tế ngay.
            </Typography>
          </Box>
          {messages.length === 1 && (
            <Stack direction="row" spacing={0.75} useFlexGap sx={{ px: 2, pt: 1.5, flexWrap: "wrap" }}>
              {suggestedQuestions.map((question) => (
                <Chip
                  key={question}
                  label={question}
                  size="small"
                  variant="outlined"
                  disabled={pending}
                  onClick={() => void send(question)}
                />
              ))}
            </Stack>
          )}
          <Stack
            role="log"
            aria-label="Nội dung trò chuyện"
            aria-live="polite"
            spacing={2}
            sx={{ p: 2, flex: 1, minHeight: 0, overflowY: "auto" }}
          >
            {messages.map((message, index) => {
              const response = message.response;
              const triage = response?.department_triage;
              const showTriage = response?.triage?.intent === 'symptoms' || response?.triage?.intent === 'appointment';
              return (
                <Box
                  key={index}
                  sx={{
                    alignSelf:
                      message.role === "user" ? "flex-end" : "flex-start",
                    maxWidth: "95%",
                  }}
                >
                  <Box
                    sx={{
                      p: 1.5,
                      borderRadius: 2,
                      bgcolor:
                        message.role === "user" ? "primary.main" : "grey.100",
                      color:
                        message.role === "user"
                          ? "primary.contrastText"
                          : "text.primary",
                    }}
                  >
                    <Typography variant="caption" sx={{ fontWeight: 700 }}>
                      {message.role === "user" ? "Bạn" : "Trợ lý"}
                    </Typography>
                    {response?.status === "emergency" ? (
                      <Alert
                        severity="error"
                        sx={{ mt: 1, whiteSpace: "pre-wrap" }}
                      >
                        {message.text}
                      </Alert>
                    ) : (
                      <Typography
                        variant="body2"
                        sx={{
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {message.text}
                      </Typography>
                    )}
                    {response?.triage && showTriage && (
                      <Alert
                        severity={response.triage.urgency === "emergency" ? "error" : response.triage.urgency === "urgent" ? "warning" : "info"}
                        sx={{ mt: 1.5, whiteSpace: "pre-wrap" }}
                      >
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                          Mức độ cần xử lý: {({ emergency: "Cấp cứu", urgent: "Cần khám sớm", routine: "Thông thường", unknown: "Chưa đủ thông tin" }[response.triage.urgency])}
                        </Typography>
                        {!!response.triage.recommended_action && <Typography variant="body2" sx={{ mt: 0.5, fontWeight: 600 }}>{response.triage.recommended_action}</Typography>}
                      </Alert>
                    )}
                    {triage && showTriage && response?.status !== "emergency" && (
                      <Box sx={{ mt: 1.5 }}>
                        {triage.status === "suggested" &&
                          triage.suggested_department ? (
                          <>
                            <Alert severity="info">
                              Khoa gợi ý:{" "}
                              <strong>{triage.suggested_department}</strong>
                            </Alert>
                            {!response.booking_recommendation && (
                              <Button
                                size="small"
                                sx={{ mt: 1 }}
                                onClick={() => {
                                  dispatch(setCurrentTab("doctors"));
                                  setOpen(false);
                                }}
                              >
                                Xem bác sĩ và chuyên khoa
                              </Button>
                            )}
                          </>
                        ) : (
                          <Alert severity="info">
                            {triage.status === "ambiguous"
                              ? "Có nhiều khoa có thể phù hợp. Bạn nên nhờ nhân viên y tế hướng dẫn thêm."
                              : "Chưa đủ thông tin để gợi ý khoa khám. Bạn nên liên hệ nhân viên y tế để được hướng dẫn."}
                          </Alert>
                        )}
                      </Box>
                    )}
                    {response?.booking_recommendation &&
                      response.status !== "emergency" && (
                        <ChatDoctorRecommendations
                          recommendation={response.booking_recommendation}
                          onSelect={selectDoctor}
                          onViewDoctors={() => {
                            dispatch(setCurrentTab("doctors"));
                            setOpen(false);
                          }}
                        />
                      )}
                    {response?.warning && (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ mt: 1, display: "block" }}
                      >
                        Lưu ý: {response.warning}
                      </Typography>
                    )}
                  </Box>
                </Box>
              );
            })}
            {pending && (
              <Stack
                direction="row"
                spacing={1}
                sx={{ alignItems: "center" }}
                role="status"
              >
                <CircularProgress size={16} />
                <Typography variant="caption">Đang xử lý…</Typography>
              </Stack>
            )}
            <div ref={end} />
          </Stack>
          {error && (
            <Alert severity="error" sx={{ mx: 2, mb: 1 }} role="alert">
              {error}
            </Alert>
          )}
          {finished ? (
            <Box sx={{ p: 2, borderTop: 1, borderColor: "divider" }}>
              <Button
                fullWidth
                variant="outlined"
                onClick={() => void reset()}
                disabled={pending}
              >
                Bắt đầu cuộc trò chuyện mới
              </Button>
            </Box>
          ) : (
            <Box
              component="form"
              onSubmit={(event) => {
                event.preventDefault();
                void send();
              }}
              sx={{ p: { xs: 1.25, sm: 2 }, borderTop: 1, borderColor: "divider" }}
            >
              <Box
                sx={{
                  border: 1,
                  borderColor: recording ? "error.main" : "divider",
                  borderRadius: 2,
                  bgcolor: "background.paper",
                  px: 1.25,
                  pt: 0.75,
                  pb: 0.75,

                }}
              >
                <TextField
                  fullWidth
                  multiline
                  minRows={1}
                  maxRows={4}
                  variant="outlined"
                  placeholder={recording ? "Đang ghi âm…" : "Nhắn tin cho trợ lý"}
                  value={draft}
                  disabled={pending}
                  slotProps={{ htmlInput: { maxLength: 2000, "aria-label": "Tin nhắn cho trợ lý AI" } }}
                  sx={{
                    "& .MuiOutlinedInput-root": {
                      p: 0.75,
                      alignItems: "flex-start",
                      "& fieldset": { border: 0 },
                      "&:hover fieldset": { border: 0 },
                      "&.Mui-focused fieldset": { border: 0 },
                    },
                    "& .MuiInputBase-input": {
                      p: 0.5,
                      lineHeight: 1.5,
                      maxHeight: 120,
                      overflowY: "auto",
                    },
                  }}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      void send();
                    }
                  }}
                />
                <Stack
                  direction="row"
                  spacing={0.5}
                  sx={{ alignItems: "center", justifyContent: "space-between", pl: 0.5 }}
                >
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ pl: 0.5, userSelect: "none" }}
                  >
                    {recording ? "Đang ghi âm · nhấn nút dừng để gửi" : `${draft.length}/2000`}
                  </Typography>
                  <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
                    <Tooltip title={recording ? "Dừng và gửi ghi âm" : "Ghi âm triệu chứng hoặc câu hỏi"}>
                      <span>
                        <IconButton
                          color={recording ? "error" : "default"}
                          disabled={pending}
                          onClick={() => void toggleRecording()}
                          aria-label={recording ? "Dừng và gửi ghi âm" : "Bắt đầu ghi âm"}
                          sx={{
                            width: 38,
                            height: 38,
                            bgcolor: recording ? "error.light" : "action.hover",
                            "&:hover": { bgcolor: recording ? "error.light" : "action.selected" },
                          }}
                        >
                          {recording ? <StopIcon /> : <MicIcon />}
                        </IconButton>
                      </span>
                    </Tooltip>
                    <IconButton
                      type="submit"
                      sx={{
                        width: 38,
                        height: 38,
                        bgcolor: "primary.main",
                        color: "primary.contrastText",
                        "&:hover": { bgcolor: "primary.dark" },
                      }}
                      disabled={pending || !draft.trim() || recording}
                      aria-label="Gửi triệu chứng"
                    >
                      {pending ? <CircularProgress size={18} color="inherit" /> : <SendIcon />}
                    </IconButton>
                  </Stack>
                </Stack>
              </Box>
            </Box>
          )}
        </Paper>
      )}
    </>
  );
}
