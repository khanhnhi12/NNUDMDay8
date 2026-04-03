const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
    host: "sandbox.smtp.mailtrap.io",
    port: 2525,
    secure: false, 
    auth: {
        user: "f7c1c52b2a2d52", // Username từ ảnh bạn chụp
        pass: "a536a26720a2ec", // Click icon con mắt trên Mailtrap để lấy
    },
});

module.exports = {
    sendMail: async function (to, password) {
        await transporter.sendMail({
            from: '"Hệ thống Admin" <admin@hutech.edu.vn>',
            to: to,
            subject: "Thông tin tài khoản mới",
            text: `Mật khẩu đăng nhập của bạn là: ${password}`,
            html: `<h3>Chào mừng thành viên mới!</h3>
                   <p>Mật khẩu đăng nhập hệ thống của bạn là: <b>${password}</b></p>`,
        });
    }
}