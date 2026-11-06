import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Container, Paper, Stack, TextField, Typography } from '@mui/material';
import { isAxiosError } from 'axios';
import { authApi } from '@/api/endpoints/auth.api';

export const PasswordRecoveryPage: React.FC = () => {
  const [phone, setPhone] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [otp, setOtp] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const confirming = Boolean(challengeId);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [complete, setComplete] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const requestOtp = async () => {
    const response = await authApi.forgotPassword(phone.trim());
    setChallengeId(response.challengeId);
    setOtp('');
    setMessage(response.message);
    setResendAt(Date.now() + 60000);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setMessage('');
    if (confirming && password !== confirmation) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    if (confirming && new TextEncoder().encode(password).length > 72) {
      setError('Mật khẩu không được vượt quá 72 byte. Vui lòng dùng mật khẩu ngắn hơn.');
      return;
    }
    setBusy(true);
    try {
      if (!confirming) {
        await requestOtp();
      } else {
        const response = await authApi.resetPassword(challengeId, otp, password);
        setMessage(response.message);
        setComplete(true);
        setPassword('');
        setConfirmation('');
      }
    } catch (failure) {
      const detail = isAxiosError(failure) ? failure.response?.data?.message : null;
      setError(typeof detail === 'string' ? detail : 'Không thể xử lý yêu cầu. Vui lòng thử lại sau.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: '#f1f5f9', display: 'flex', alignItems: 'center', p: 2 }}>
      <Container maxWidth="sm">
        <Paper elevation={0} sx={{ p: { xs: 3, sm: 4.5 }, borderRadius: 3, border: '1px solid #e2e8f0' }}>
          <Stack spacing={2.5}>
            <Typography variant="h5" sx={{ fontWeight: 700 }}>{confirming ? 'Đặt lại mật khẩu' : 'Quên mật khẩu'}</Typography>
            <Typography color="text.secondary">
              {confirming ? 'Nhập mã OTP đã nhận qua số điện thoại và mật khẩu mới.' : 'Nhập số điện thoại đã đăng ký để nhận OTP có hiệu lực 5 phút.'}
            </Typography>
            {error && <Alert severity="error">{error}</Alert>}
            {message && <Alert severity="success">{message}</Alert>}
            {!complete && (
              <Box component="form" onSubmit={submit}>
                <Stack spacing={2.5}>
                  {confirming ? <>
                    <TextField required fullWidth label="Mã OTP" autoComplete="one-time-code" value={otp} onChange={(e) => setOtp(e.target.value)} slotProps={{ htmlInput: { inputMode: "numeric", pattern: "[0-9]{6}", minLength: 6, maxLength: 6 } }} disabled={busy} />
                    <TextField required fullWidth label="Mật khẩu mới" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} slotProps={{ htmlInput: { minLength: 6, maxLength: 72 } }} helperText="Ít nhất 6 ký tự, tối đa 72 byte." disabled={busy} />
                    <TextField required fullWidth label="Xác nhận mật khẩu mới" type="password" autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} slotProps={{ htmlInput: { minLength: 6, maxLength: 72 } }} disabled={busy} />
                  </> : <TextField required fullWidth label="Số điện thoại đã đăng ký" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={busy} />}
                  <Button type="submit" variant="contained" size="large" disabled={busy} startIcon={busy ? <CircularProgress size={18} color="inherit" /> : undefined}>
                    {confirming ? 'Lưu mật khẩu mới' : 'Gửi mã OTP'}
                  </Button>
                </Stack>
              </Box>
            )}
            {confirming && !complete && <>
              <Button disabled={busy || now < resendAt} onClick={async () => {
                setBusy(true); setError('');
                try { await requestOtp(); } catch { setError('Không thể gửi lại OTP. Vui lòng thử lại sau.'); }
                finally { setBusy(false); }
              }}>{now < resendAt ? `Gửi lại OTP sau ${Math.ceil((resendAt - now) / 1000)} giây` : 'Gửi lại OTP'}</Button>
              <Button disabled={busy} onClick={() => { setChallengeId(''); setOtp(''); setMessage(''); setError(''); }}>Đổi số điện thoại</Button>
            </>}
            <Button href="/" disabled={busy}>Quay lại đăng nhập</Button>
          </Stack>
        </Paper>
      </Container>
    </Box>
  );
};
