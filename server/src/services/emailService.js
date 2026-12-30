const nodemailer = require("nodemailer");

function getMailConfig() {
  const host = String(
    process.env.SMTP_HOST || process.env.MAIL_HOST || ""
  ).trim();
  const port = Number(process.env.SMTP_PORT || process.env.MAIL_PORT || 587);
  const user = String(
    process.env.SMTP_USER || process.env.EMAIL_USER || ""
  ).trim();
  const pass = String(process.env.SMTP_PASS || process.env.EMAIL_PASS || "")
    .replace(/\s+/g, "")
    .trim();

  // Prefer SMTP_USER for Gmail so From matches the authenticated account
  const rawFrom = String(
    process.env.EMAIL_FROM || process.env.MAIL_FROM || ""
  ).trim();
  const from =
    host === "smtp.gmail.com" && user
      ? rawFrom.includes(`<${user}>`)
        ? rawFrom
        : `NovaChic <${user}>`
      : rawFrom ||
        (user ? `NovaChic <${user}>` : "NovaChic <no-reply@novachic.local>");

  if (!host) {
    return null;
  }

  const resolvedPort = Number.isFinite(port) ? port : 587;

  return {
    host,
    port: resolvedPort,
    secure:
      String(process.env.SMTP_SECURE || "").toLowerCase() === "true" ||
      resolvedPort === 465,
    auth: user && pass ? { user, pass } : undefined,
    from,
  };
}

function isEmailConfigured() {
  const cfg = getMailConfig();
  return Boolean(cfg && cfg.auth);
}

function createTransporter() {
  const cfg = getMailConfig();
  if (!cfg) return null;

  return {
    from: cfg.from,
    transporter: nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: cfg.auth,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    }),
  };
}

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatPkr(amount = 0) {
  const num = Number(amount);
  const safe = Number.isFinite(num) ? num : 0;
  return `Rs.${safe.toLocaleString("en-US", {
    maximumFractionDigits: 0,
  })}`;
}

function normalizeReceiptData(order = {}, options = {}) {
  const customerName = String(
    order?.user?.name ||
      order?.shippingAddress?.fullName ||
      order?.customerName ||
      "Customer"
  ).trim();

  const firstName = customerName.split(/\s+/)[0] || "Customer";
  const orderId = String(order?._id || "");
  const orderCode =
    order?.orderNumber ||
    order?.code ||
    orderId.slice(-8).toUpperCase() ||
    "ORDER";

  const rawItems = Array.isArray(order?.items) ? order.items : [];
  const items = rawItems.map((it) => {
    const qty = Number(it?.quantity ?? it?.qty ?? 1) || 1;
    const unitPrice = Number(it?.price ?? it?.unitPrice ?? 0) || 0;
    const lineTotal = Number.isFinite(Number(it?.total ?? it?.lineTotal))
      ? Number(it?.total ?? it?.lineTotal)
      : unitPrice * qty;

    const sku = String(it?.sku || it?.code || "").trim();
    const baseName = String(it?.name || it?.title || "Item").trim();
    const title = sku ? `${baseName} (${sku}) × ${qty}` : `${baseName} × ${qty}`;

    const variantParts = [it?.size, it?.color || it?.colour]
      .map((v) => String(v || "").trim())
      .filter(Boolean);

    const imageUrl = String(
      it?.image ||
        it?.thumbnail ||
        (Array.isArray(it?.images) ? it.images[0] : "") ||
        ""
    ).trim();

    return {
      title,
      variant: variantParts.join(" / "),
      imageUrl,
      lineTotal,
    };
  });

  const subtotal =
    Number.isFinite(Number(order?.subtotal)) && Number(order?.subtotal) > 0
      ? Number(order.subtotal)
      : items.reduce((sum, i) => sum + i.lineTotal, 0);

  const shipping = Number.isFinite(Number(order?.shippingFee ?? order?.shipping))
    ? Number(order?.shippingFee ?? order?.shipping)
    : 280;

  const taxes = Number.isFinite(Number(order?.tax ?? order?.taxes))
    ? Number(order?.tax ?? order?.taxes)
    : 0;

  const total =
    Number.isFinite(Number(order?.totalAmount ?? order?.total)) &&
    Number(order?.totalAmount ?? order?.total) > 0
      ? Number(order.totalAmount ?? order.total)
      : subtotal + shipping + taxes;

  const clientBase = String(
    process.env.CLIENT_URL || "http://localhost:5173"
  ).replace(/\/+$/, "");

  const orderUrl =
    options.orderUrl ||
    `${clientBase}/orders${orderId ? `?order=${orderId}` : ""}`;
  const storeUrl = options.storeUrl || `${clientBase}/shop`;

  const addressLine = [
    order?.user?.address || order?.shippingAddress?.address,
    order?.user?.city || order?.shippingAddress?.city,
  ]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .join(", ");

  return {
    brandName: "NOVACHIC",
    supportEmail: String(
      process.env.SUPPORT_EMAIL || "hello@novachic.com"
    ).trim(),
    supportPhone: String(
      process.env.SUPPORT_PHONE || "042-111-384-642"
    ).trim(),
    firstName,
    orderId,
    orderCode,
    isResend: Boolean(options.isResend),
    status: String(order?.orderStatus || "Pending"),
    paymentMethod: String(order?.paymentMethod || "COD"),
    paymentStatus: String(order?.paymentStatus || "Pending"),
    addressLine,
    items,
    subtotal,
    shipping,
    taxes,
    total,
    orderUrl,
    storeUrl,
  };
}

function buildOrderReceiptHtml(order = {}, options = {}) {
  const d = normalizeReceiptData(order, options);

  const itemsHtml = d.items
    .map((item) => {
      const thumbHtml =
        item.imageUrl && /^https?:\/\//i.test(item.imageUrl)
          ? `<img src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(
              item.title
            )}" width="56" height="68" style="display:block;width:56px;height:68px;object-fit:cover;border-radius:4px;background:#f4f4f5;" />`
          : `<div style="width:56px;height:68px;border-radius:4px;background:#f4f4f5;"></div>`;

      return `
        <tr>
          <td style="padding:14px 0;border-bottom:1px solid #ececec;vertical-align:top;width:68px;">
            ${thumbHtml}
          </td>
          <td style="padding:14px 12px;border-bottom:1px solid #ececec;vertical-align:top;">
            <div style="font-size:14px;font-weight:600;color:#111111;line-height:1.35;">
              ${escapeHtml(item.title)}
            </div>
            ${
              item.variant
                ? `<div style="font-size:13px;color:#6b7280;margin-top:3px;line-height:1.35;">${escapeHtml(
                    item.variant
                  )}</div>`
                : ""
            }
          </td>
          <td style="padding:14px 0;border-bottom:1px solid #ececec;vertical-align:middle;text-align:right;white-space:nowrap;font-size:14px;font-weight:500;color:#111111;">
            ${formatPkr(item.lineTotal)}
          </td>
        </tr>
      `;
    })
    .join("");

  const emptyItemsRow = `
    <tr>
      <td style="padding:14px 0;border-bottom:1px solid #ececec;font-size:14px;color:#6b7280;">
        No items listed
      </td>
    </tr>
  `;

  const resendNote = d.isResend
    ? `<div style="font-size:12px;color:#6b7280;margin-bottom:8px;">Resent receipt for Order #${escapeHtml(
        d.orderCode
      )}</div>`
    : "";

  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px 12px;background:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111111;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:8px;padding:32px;">
      <tr>
        <td>
          ${resendNote}
          <h2 style="margin:0 0 14px;font-size:20px;font-weight:700;color:#111111;">
            Thank you for shopping with ${escapeHtml(d.brandName)}!
          </h2>

          <p style="margin:0 0 10px;font-size:14px;line-height:1.6;">Hi ${escapeHtml(
            d.firstName
          )},</p>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">
            Your order has been successfully placed—thank you for shopping with us!
          </p>

          <div style="font-size:14px;font-weight:700;margin:16px 0 6px;">Order Confirmation:</div>
          <p style="margin:0 0 8px;font-size:14px;line-height:1.6;">
            <strong>COD Orders:</strong> You’ll receive a confirmation via SMS and call. You can also confirm your order by replying to this email.
          </p>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">
            <strong>Paid Orders:</strong> No further action is required—your order is already confirmed.
          </p>

          <div style="font-size:14px;font-weight:700;margin:16px 0 6px;">Delivery Timelines:</div>
          <ul style="margin:0 0 14px;padding-left:20px;font-size:14px;line-height:1.6;">
            <li>Within Pakistan: 3–5 working days (7–10 during sales)</li>
            <li>International: 7–10 working days (10–14 during sales)</li>
          </ul>

          <p style="margin:0 0 10px;font-size:14px;line-height:1.6;">
            <strong>Note:</strong> No return/exchange on sale items.
          </p>
          <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">
            Your order may arrive in multiple packages; COD payments will be split accordingly.
          </p>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">
            <strong>Important:</strong> To protect yourself from scams, please do not make any advance payments via JazzCash, Easypaisa, or bank transfer for COD orders before receiving your parcel. If anyone asks for an advance payment, please report it immediately at
            <a href="mailto:${escapeHtml(d.supportEmail)}" style="color:#111111;">${escapeHtml(
    d.supportEmail
  )}</a>
            or call ${escapeHtml(d.supportPhone)}.
          </p>

          <p style="margin:0 0 4px;font-size:14px;line-height:1.6;">
            We’re excited to bring style and elegance to your wardrobe.
          </p>
          <p style="margin:0 0 22px;font-size:14px;font-weight:600;">Team ${escapeHtml(
            d.brandName
          )}</p>

          <div style="margin:0 0 28px;font-size:14px;">
            <a href="${escapeHtml(
              d.orderUrl
            )}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:6px;font-weight:600;margin-right:10px;">
              View your order
            </a>
            <span style="color:#6b7280;">or</span>
            <a href="${escapeHtml(
              d.storeUrl
            )}" style="color:#111111;text-decoration:underline;margin-left:8px;">
              Visit our store
            </a>
          </div>

          <h3 style="margin:0 0 8px;font-size:18px;font-weight:700;color:#111111;border-top:1px solid #e5e7eb;padding-top:20px;">
            Order summary
          </h3>

          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
            ${itemsHtml || emptyItemsRow}
          </table>

          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:18px;border-collapse:collapse;">
            <tr>
              <td style="padding:5px 0;font-size:14px;color:#4b5563;">Subtotal (Incl. GST)</td>
              <td style="padding:5px 0;font-size:14px;font-weight:600;text-align:right;color:#111111;">${formatPkr(
                d.subtotal
              )}</td>
            </tr>
            <tr>
              <td style="padding:5px 0;font-size:14px;color:#4b5563;">Shipping</td>
              <td style="padding:5px 0;font-size:14px;font-weight:600;text-align:right;color:#111111;">${formatPkr(
                d.shipping
              )}</td>
            </tr>
            <tr>
              <td style="padding:5px 0;font-size:14px;color:#4b5563;">Taxes</td>
              <td style="padding:5px 0;font-size:14px;font-weight:600;text-align:right;color:#111111;">${formatPkr(
                d.taxes
              )}</td>
            </tr>
            <tr>
              <td style="padding:14px 0 0;font-size:16px;color:#111111;border-top:1px solid #e5e7eb;">Total</td>
              <td style="padding:14px 0 0;font-size:20px;font-weight:700;text-align:right;color:#111111;border-top:1px solid #e5e7eb;">
                ${formatPkr(d.total)} PKR
              </td>
            </tr>
          </table>

          <div style="margin-top:20px;font-size:12px;color:#6b7280;line-height:1.5;">
            Order #${escapeHtml(d.orderCode)} · Status: ${escapeHtml(
    d.status
  )} · Payment: ${escapeHtml(d.paymentMethod)} (${escapeHtml(
    d.paymentStatus
  )})${d.addressLine ? `<br />Shipping Address: ${escapeHtml(d.addressLine)}` : ""}
          </div>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function buildOrderReceiptText(order = {}, options = {}) {
  const d = normalizeReceiptData(order, options);
  return [
    `Thank you for shopping with ${d.brandName}!`,
    `Hi ${d.firstName},`,
    "Your order has been successfully placed—thank you for shopping with us!",
    "",
    "Order Confirmation:",
    "COD Orders: You’ll receive a confirmation via SMS and call. You can also confirm your order by replying to this email.",
    "Paid Orders: No further action is required—your order is already confirmed.",
    "",
    "Delivery Timelines:",
    "- Within Pakistan: 3–5 working days (7–10 during sales)",
    "- International: 7–10 working days (10–14 during sales)",
    "Note: No return/exchange on sale items.",
    "Your order may arrive in multiple packages; COD payments will be split accordingly.",
    `Important: To protect yourself from scams, please do not make any advance payments via JazzCash, Easypaisa, or bank transfer for COD orders before receiving your parcel. If anyone asks for an advance payment, please report it immediately at ${d.supportEmail} or call ${d.supportPhone}.`,
    "",
    "We’re excited to bring style and elegance to your wardrobe.",
    `Team ${d.brandName}`,
    `View your order: ${d.orderUrl}`,
    `Visit our store: ${d.storeUrl}`,
    "",
    "Order summary",
    ...(d.items.length
      ? d.items.flatMap((i) => [
          `${i.title} — ${formatPkr(i.lineTotal)}`,
          ...(i.variant ? [`  ${i.variant}`] : []),
        ])
      : ["- No items listed"]),
    `Subtotal (Incl. GST): ${formatPkr(d.subtotal)}`,
    `Shipping: ${formatPkr(d.shipping)}`,
    `Taxes: ${formatPkr(d.taxes)}`,
    `Total: ${formatPkr(d.total)} PKR`,
    ...(d.addressLine ? [`Shipping Address: ${d.addressLine}`] : []),
  ].join("\n");
}

async function sendOrderConfirmationEmail(order, options = {}) {
  const to = String(order?.user?.email || order?.email || "").trim();
  if (!to) {
    const err = new Error("Order recipient email is missing.");
    err.statusCode = 400;
    throw err;
  }

  const mail = createTransporter();
  if (!mail) {
    const err = new Error(
      "Email service unavailable: SMTP_HOST is not configured."
    );
    err.statusCode = 503;
    throw err;
  }

  const d = normalizeReceiptData(order, options);
  const subject = d.isResend
    ? `Resent Receipt — Order #${d.orderCode} | ${d.brandName}`
    : `${d.brandName} Order Confirmed — #${d.orderCode}`;

  try {
    const info = await mail.transporter.sendMail({
      from: mail.from,
      to,
      subject,
      text: buildOrderReceiptText(order, options),
      html: buildOrderReceiptHtml(order, options),
    });

    return info;
  } catch (err) {
    console.error("[Mailer] sendOrderConfirmationEmail failed:", {
      to,
      from: mail.from,
      code: err?.code,
      responseCode: err?.responseCode,
      message: err?.message,
    });
    const serviceErr = new Error(
      err?.code === "EAUTH"
        ? "Email service unavailable: SMTP authentication failed."
        : "Email service unavailable"
    );
    serviceErr.statusCode = 503;
    serviceErr.cause = err;
    throw serviceErr;
  }
}

module.exports = {
  isEmailConfigured,
  buildOrderReceiptHtml,
  buildOrderReceiptText,
  sendOrderConfirmationEmail,
  resendOrderEmail: (order, options = {}) =>
    sendOrderConfirmationEmail(order, { ...options, isResend: true }),
};