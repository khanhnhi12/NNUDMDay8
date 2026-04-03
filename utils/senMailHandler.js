const nodemailer = require("nodemailer");

// Cấu hình Mailtrap
const transporter = nodemailer.createTransport({
  host: "sandbox.smtp.mailtrap.io",
  port: 2525,
  auth: {
    user: "",
    pass: "",
  },
});

module.exports = {
  sendMail: async function (toEmail, content) {
    try {
      let info = await transporter.sendMail({
        from: '"Hệ thống Shop" <admin@shop.com>', // Người gửi ảo
        to: toEmail, // Email người nhận
        subject: "Thông tin tài khoản mới của bạn", // Tiêu đề
        text: content, // Nội dung text
      });
      console.log("Đã gửi mail tới", toEmail, "| ID:", info.messageId);
      return true;
    } catch (error) {
      console.error("Lỗi gửi mail: ", error);
      throw error;
    }
  },
};
