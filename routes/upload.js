var express = require("express");
var router = express.Router();
let fs = require("fs"); // Thêm thư viện này để xóa file
let { uploadImage, uploadExcel } = require("../utils/upload");
let path = require("path");
let exceljs = require("exceljs");
let categoryModel = require("../schemas/categories");
let productModel = require("../schemas/products");
let inventoryModel = require("../schemas/inventories");
let mongoose = require("mongoose");
let slugify = require("slugify");
let crypto = require("crypto");
let userController = require("../controllers/users");
let cartModel = require("../schemas/carts");
let userModel = require("../schemas/users");
let { sendMail } = require("../utils/senMailHandler");

router.post("/one_file", uploadImage.single("file"), function (req, res, next) {
  if (!req.file) {
    res.status(404).send({
      message: "file khong duoc de trong",
    });
    return;
  }
  res.send({
    filename: req.file.filename,
    path: req.file.path,
    size: req.file.size,
  });
});

router.post(
  "/multiple_file",
  uploadImage.array("files"),
  function (req, res, next) {
    if (!req.files) {
      res.status(404).send({
        message: "file khong duoc de trong",
      });
      return;
    }
    res.send(
      req.files.map((f) => {
        return {
          filename: f.filename,
          path: f.path,
          size: f.size,
        };
      }),
    );
  },
);

router.get("/:filename", function (req, res, next) {
  let pathFile = path.join(__dirname, "../uploads", req.params.filename);
  res.sendFile(pathFile);
});

router.post(
  "/excel",
  uploadExcel.single("file"),
  async function (req, res, next) {
    let workbook = new exceljs.Workbook();
    let pathFile = path.join(__dirname, "../uploads", req.file.filename);
    await workbook.xlsx.readFile(pathFile);
    let worksheet = workbook.worksheets[0];
    let result = [];
    let categories = await categoryModel.find({});
    let categoriesMap = new Map();
    for (const category of categories) {
      categoriesMap.set(category.name, category._id);
    }
    let products = await productModel.find({});
    let getTitle = products.map((p) => p.title);
    let getSku = products.map((p) => p.sku);
    for (let row = 2; row <= worksheet.rowCount; row++) {
      let rowErrors = [];
      const cells = worksheet.getRow(row);
      let sku = cells.getCell(1).value;
      let title = cells.getCell(2).value;
      let category = cells.getCell(3).value;
      let price = Number.parseInt(cells.getCell(4).value);
      let stock = Number.parseInt(cells.getCell(5).value);
      if (price < 0 || isNaN(price)) {
        rowErrors.push("price phai so duong");
      }
      if (stock < 0 || isNaN(stock)) {
        rowErrors.push("stock phai so duong");
      }
      if (!categoriesMap.has(category)) {
        rowErrors.push("category khong hop le");
      }
      if (getTitle.includes(title)) {
        rowErrors.push("title da ton tai");
      }
      if (getSku.includes(sku)) {
        rowErrors.push("sku da ton tai");
      }
      if (rowErrors.length > 0) {
        result.push(rowErrors);
        continue;
      }
      let session = await mongoose.startSession();
      session.startTransaction();
      try {
        let newObj = new productModel({
          sku: sku,
          title: title,
          slug: slugify(title, {
            replacement: "-",
            lower: true,
            locale: "vi",
          }),
          price: price,
          description: title,
          category: categoriesMap.get(category),
        });
        await newObj.save({ session });
        let newInventory = new inventoryModel({
          product: newObj._id,
          stock: stock,
        });
        await newInventory.save({ session });
        await session.commitTransaction();
        await session.endSession();
        await newInventory.populate("product");
        getSku.push(sku);
        getTitle.push(title);
        result.push(newInventory);
      } catch (error) {
        await session.abortTransaction();
        await session.endSession();
        result.push(error.message);
      }
    }

    // Xóa file rác sau khi import Excel sản phẩm xong
    try {
      fs.unlinkSync(pathFile);
    } catch (err) {
      console.log("Khong the xoa file rac: ", err);
    }

    res.send(result);
  },
);

router.post(
  "/excel_users",
  uploadExcel.single("file"),
  async function (req, res, next) {
    if (!req.file) {
      res.status(400).send({ message: "Vui lòng upload file" });
      return;
    }

    let workbook = new exceljs.Workbook();
    let pathFile = path.join(__dirname, "../uploads", req.file.filename);
    await workbook.xlsx.readFile(pathFile);
    let worksheet = workbook.worksheets[0];

    let result = [];

    // Lấy trước dữ liệu để check trùng lặp username/email
    let existingUsers = await userModel.find({});
    let existingUsernames = existingUsers.map((u) => u.username);
    let existingEmails = existingUsers.map((u) => u.email);

    for (let row = 2; row <= worksheet.rowCount; row++) {
      let rowErrors = [];
      const cells = worksheet.getRow(row);

      // Lấy giá trị thô từ ô Excel
      let rawUsername = cells.getCell(1).value;
      let rawEmail = cells.getCell(2).value;

      // Xử lý đọc công thức Excel hoặc chuỗi bình thường
      let username = rawUsername?.result || rawUsername?.text || rawUsername;
      let email = rawEmail?.result || rawEmail?.text || rawEmail;

      // Ép kiểu về chuỗi (String)
      username = username ? String(username).trim() : "";
      email = email ? String(email).trim() : "";

      // Validate
      if (!username) rowErrors.push("Username trống");
      if (!email) rowErrors.push("Email trống");
      if (existingUsernames.includes(username))
        rowErrors.push("Username đã tồn tại");
      if (existingEmails.includes(email)) rowErrors.push("Email đã tồn tại");

      if (rowErrors.length > 0) {
        result.push({ row, status: "Thất bại", errors: rowErrors });
        continue;
      }

      // Tạo password random 16 kí tự (8 bytes hex)
      let randomPassword = crypto.randomBytes(8).toString("hex");

      // ID role user (Lấy theo hardcode bạn đang dùng ở file auth.js)
      let roleUserId = "69aa8360450df994c1ce6c4c";

      let session = await mongoose.startSession();
      session.startTransaction();

      try {
        // 1. Tạo User
        let newUser = userController.CreateAnUser(
          username,
          randomPassword,
          email,
          roleUserId,
        );
        await newUser.save({ session });

        // 2. Tạo Cart cho User
        let newCart = new cartModel({ user: newUser._id });
        await newCart.save({ session });

        // 3. CHỐT TRANSACTION TRƯỚC (Thành công thì lưu DB luôn)
        await session.commitTransaction();
        await session.endSession();

        // 4. GỬI MAIL NGẦM (Không dùng await để vòng lặp chạy cái vèo)
        let emailContent = `Chào ${username},\n\nTài khoản của bạn đã được tạo thành công.\nMật khẩu đăng nhập của bạn là: ${randomPassword}`;
        sendMail(email, emailContent).catch((err) =>
          console.log("Lỗi gửi mail ở row", row, err),
        );

        // Đẩy vào mảng để check cho các dòng Excel tiếp theo
        existingUsernames.push(username);
        existingEmails.push(email);

        result.push({
          row: row,
          username: username,
          email: email,
          status: "Thành công",
          password_hien_thi: randomPassword,
        });
      } catch (error) {
        // Hủy nếu có lỗi lúc lưu database
        await session.abortTransaction();
        await session.endSession();
        result.push({ row: row, status: "Thất bại", error: error.message });
      }
    }

    // Tự động xóa file sau khi chạy xong để đỡ rác thư mục uploads
    try {
      fs.unlinkSync(pathFile);
    } catch (err) {
      console.log("Khong the xoa file rac: ", err);
    }

    res.send(result);
  },
);

module.exports = router;
