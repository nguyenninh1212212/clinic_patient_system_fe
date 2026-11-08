import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Container, Paper, Stack, TextField, Typography } from '@mui/material';
import { isAxiosError } from 'axios';
import { authApi } from '@/api/endpoints/auth.api';
import { setMemoryAccessToken, useAppDispatch } from '@/store/index';
import { setCredentials } from '@/store/slices/authSlice';

export const CompletePhonePage: React.FC = () => {
  const dispatch = useAppDispatch();
  const [intent] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('intent') || '');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const valid = /^[a-f0-9]{64}$/.test(intent);
  useEffect(() => {
    window.history.replaceState(null, '', '/auth/complete-profile');
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const request = async () => {
    const compact = phone.trim().replace(/[\s().-]/g, '');
    const local = compact.replace(/^(?:\+84|84)/, '0');
    if (!/^0[35789]\d{8}$/.test(local)) {
      setPhoneError('Vui l\u00f2ng nh\u1eadp s\u1ed1 di \u0111\u1ed9ng Vi\u1ec7t Nam h\u1ee3p l\u1ec7, v\u00ed d\u1ee5 0982782019 ho\u1eb7c +84982782019.');
      return;
    }
    setPhoneError('');
    const normalized = `+84${local.slice(1)}`;
    const result = await authApi.requestSocialPhone(intent, normalized);
    setPhone(normalized);
    setMessage(result.message);
    setSent(true);
    setOtp('');
    setResendAt(Date.now() + 60000);
  };
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await action(); }
    catch (failure) {
      const detail = isAxiosError(failure) ? failure.response?.data?.message : null;
      setError(typeof detail === 'string' ? detail : 'Không thể hoàn tất yêu cầu. Vui lòng thử lại.');
    } finally { setBusy(false); }
  };
  return <Box sx={{ minHeight: '100vh', bgcolor: '#f1f5f9', display: 'flex', alignItems: 'center', p: 2 }}>
    <Container maxWidth="sm"><Paper sx={{ p: 4, borderRadius: 3 }}><Stack spacing={2.5}>
      <Typography variant="h5">Bổ sung số điện thoại</Typography>
      <Typography>Vui lòng xác minh số điện thoại để hoàn tất đăng ký hoặc đăng nhập Google/Facebook.</Typography>
      {!valid && <Alert severity="error">Phiên đăng ký không hợp lệ. Vui lòng đăng nhập Google/Facebook lại.</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      {message && <Alert severity="success">{message}</Alert>}
      {valid && <Box component="form" onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          if (!sent) { await request(); return; }
          const session = await authApi.completeSocialPhone(intent, otp);
          setMemoryAccessToken(session.accessToken);
          dispatch(setCredentials(session));
          window.location.assign('/');
        });
      }}><Stack spacing={2}>
        <TextField required fullWidth label="Số điện thoại" type="tel" autoComplete="tel" value={phone} onChange={(e) => { setPhone(e.target.value); setPhoneError(''); }} error={Boolean(phoneError)} helperText={phoneError || 'VD: 0982782019 ho\u1eb7c +84982782019'} placeholder="0982782019" slotProps={{ htmlInput: { inputMode: 'tel', maxLength: 24 } }} disabled={busy || sent} />
        {sent && <TextField required fullWidth label="Mã OTP" autoComplete="one-time-code" value={otp} onChange={(e) => setOtp(e.target.value)} slotProps={{ htmlInput: { inputMode: 'numeric', pattern: '[0-9]{6}', maxLength: 6 } }} disabled={busy} />}
        <Button type="submit" variant="contained" disabled={busy}>{busy ? 'Đang xử lý…' : sent ? 'Xác minh và tiếp tục' : 'Gửi mã OTP'}</Button>
      </Stack></Box>}
      {sent && <>
        <Button disabled={busy || now < resendAt} onClick={() => void run(request)}>{now < resendAt ? `Gửi lại sau ${Math.ceil((resendAt - now) / 1000)} giây` : 'Gửi lại OTP'}</Button>
        <Button disabled={busy} onClick={() => { setSent(false); setOtp(''); setMessage(''); }}>Đổi số điện thoại</Button>
      </>}
      <Button href="/" disabled={busy}>Quay lại đăng nhập</Button>
    </Stack></Paper></Container>
  </Box>;
};
