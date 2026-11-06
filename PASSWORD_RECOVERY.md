Khôi phục mật khẩu bệnh nhân chỉ dùng số điện thoại qua SpeedSMS.

- POST /auth/patients/forgot-password: { phone }, trả về challengeId và expiresAt.
- POST /auth/patients/reset-password: { challengeId, otp, password }.
- OTP 6 chữ số, TTL Redis 5 phút, tối đa 5 lần nhập sai; gửi lại sau 60 giây.
- Dùng số điện thoại của tài khoản bệnh nhân, không dùng số trong hồ sơ y tế.

Backend dùng dịch vụ SpeedSmsDeliveryService hiện có. Cần Redis hoạt động và các biến:
SPEEDSMS_ACCESS_TOKEN, SPEEDSMS_OTP_SMS_TYPE, SPEEDSMS_OTP_SENDER (nếu loại gửi yêu cầu),
SPEEDSMS_OTP_MESSAGE (chứa {otp}), PATIENT_IDENTITY_OTP_SECRET (ít nhất 32 ký tự).
Kênh giao nhận thực tế phụ thuộc SPEEDSMS_OTP_SMS_TYPE đang cấu hình.
Không cần webhook email hoặc PATIENT_PASSWORD_RESET_URL cho luồng này.

Đăng ký email bắt buộc có số điện thoại Việt Nam hợp lệ. Các số dạng 0, 84,
+84 được chuẩn hóa và kiểm tra trùng trước khi tạo tài khoản.

Google/Facebook chưa có số điện thoại sẽ chuyển tới /auth/complete-profile.
Backend chỉ lưu phiên OAuth tạm thời trong Redis (15 phút), chưa tạo tài khoản
và chưa cấp phiên đăng nhập. Người dùng phải nhập số điện thoại, nhận OTP
qua SpeedSMS và xác minh thành công mới được tạo tài khoản. Tài khoản OAuth
cũ thiếu số điện thoại cũng phải bổ sung trước khi đăng nhập.

- POST /auth/patients/social/phone/request: { intent, phone }.
- POST /auth/patients/social/phone/complete: { intent, otp }.
