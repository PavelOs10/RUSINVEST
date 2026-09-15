import nodemailer, { type Transporter } from "nodemailer";

let cachedTransporter: Transporter | null = null;

function getAppUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://rusinvestcargo.ru").replace(/\/$/, "");
}

function isSmtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (!isSmtpConfigured()) return null;
  if (cachedTransporter) return cachedTransporter;

  cachedTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 465,
    secure: process.env.SMTP_SECURE !== "false",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
  return cachedTransporter;
}

function verificationEmailHtml(code: string, fullName: string) {
  const logoUrl = `${getAppUrl()}/logos/rusinvest-logo.png`;
  const codeChars = code.split("");

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Подтверждение почты — РУСИНВЕСТ</title>
</head>
<body style="margin:0;padding:0;background-color:#f2f1ee;font-family:'Segoe UI',Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f2f1ee;padding:32px 16px;">
<tr>
<td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.06);">
<tr>
<td style="background-color:#ffffff;padding:28px 32px;text-align:center;border-bottom:1px solid #ece6e2;">
<img src="${logoUrl}" alt="РУСИНВЕСТ" height="36" style="height:36px;width:auto;display:inline-block;" />
</td>
</tr>
<tr>
<td style="padding:40px 36px 8px;text-align:center;">
<div style="display:inline-flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:50%;background-color:#fdeaea;margin-bottom:20px;">
<span style="font-size:26px;line-height:56px;">✉️</span>
</div>
<h1 style="margin:0 0 10px;font-size:20px;line-height:1.35;color:#171412;font-weight:700;">
Здравствуйте${fullName ? `, ${fullName}` : ""}!
</h1>
<p style="margin:0;font-size:14px;line-height:1.6;color:#5f5952;">
Вы регистрируетесь в системе <strong>РУСИНВЕСТ Онлайн</strong>.
Введите код ниже на странице регистрации, чтобы подтвердить адрес электронной почты.
</p>
</td>
</tr>
<tr>
<td style="padding:20px 36px 8px;text-align:center;">
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;">
<tr>
${codeChars
  .map(
    (ch) => `<td style="width:44px;height:56px;background-color:#f7f2f1;border:1.5px solid #e6ded9;border-radius:10px;text-align:center;vertical-align:middle;font-size:26px;font-weight:700;letter-spacing:0;color:#a02121;font-family:'Courier New',monospace;padding:0;">${ch}</td><td style="width:8px;">&nbsp;</td>`
  )
  .join("")}
</tr>
</table>
</td>
</tr>
<tr>
<td style="padding:16px 36px 0;text-align:center;">
<p style="margin:0;font-size:13px;color:#9a938c;">
Код действителен в течение 15 минут. Если вы не запрашивали регистрацию — просто проигнорируйте это письмо.
</p>
</td>
</tr>
<tr>
<td style="padding:32px 36px 36px;">
<hr style="border:none;border-top:1px solid #ece6e2;margin:0 0 20px;" />
<p style="margin:0;font-size:12px;line-height:1.6;color:#b3ada6;text-align:center;">
После подтверждения почты администратор проверит данные компании и откроет доступ к сервису.<br />
Это письмо отправлено автоматически, отвечать на него не нужно.
</p>
</td>
</tr>
</table>
<p style="margin:20px 0 0;font-size:12px;color:#b3ada6;">© ${new Date().getFullYear()} РУСИНВЕСТ. Все права защищены.</p>
</td>
</tr>
</table>
</body>
</html>`;
}

function verificationEmailText(code: string, fullName: string) {
  return `Здравствуйте${fullName ? `, ${fullName}` : ""}!

Код подтверждения email для регистрации в РУСИНВЕСТ Онлайн: ${code}

Код действителен 15 минут. Если вы не запрашивали регистрацию — проигнорируйте это письмо.`;
}

/**
 * Отправляет письмо с 6-значным кодом подтверждения email через Yandex SMTP.
 * Если SMTP не настроен (например, в локальной разработке), молча пропускает
 * отправку и пишет код в консоль — чтобы не блокировать регистрацию.
 */
export async function sendVerificationCodeEmail(to: string, code: string, fullName = "") {
  const transporter = getTransporter();
  if (!transporter) {
    console.warn(`[mailer] SMTP не настроен — код подтверждения для ${to}: ${code}`);
    return { sent: false };
  }

  await transporter.sendMail({
    from: process.env.SMTP_FROM || `РУСИНВЕСТ <${process.env.SMTP_USER}>`,
    to,
    subject: `${code} — код подтверждения почты РУСИНВЕСТ`,
    text: verificationEmailText(code, fullName),
    html: verificationEmailHtml(code, fullName),
  });

  return { sent: true };
}

function passwordResetEmailHtml(resetUrl: string, fullName: string) {
  const logoUrl = `${getAppUrl()}/logos/rusinvest-logo.png`;

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Восстановление пароля — РУСИНВЕСТ</title>
</head>
<body style="margin:0;padding:0;background-color:#f2f1ee;font-family:'Segoe UI',Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f2f1ee;padding:32px 16px;">
<tr>
<td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.06);">
<tr>
<td style="background-color:#ffffff;padding:28px 32px;text-align:center;border-bottom:1px solid #ece6e2;">
<img src="${logoUrl}" alt="РУСИНВЕСТ" height="36" style="height:36px;width:auto;display:inline-block;" />
</td>
</tr>
<tr>
<td style="padding:40px 36px 8px;text-align:center;">
<div style="display:inline-flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:50%;background-color:#fdeaea;margin-bottom:20px;">
<span style="font-size:26px;line-height:56px;">🔑</span>
</div>
<h1 style="margin:0 0 10px;font-size:20px;line-height:1.35;color:#171412;font-weight:700;">
Здравствуйте${fullName ? `, ${fullName}` : ""}!
</h1>
<p style="margin:0;font-size:14px;line-height:1.6;color:#5f5952;">
Мы получили запрос на восстановление пароля к вашей учётной записи в системе
<strong>РУСИНВЕСТ Онлайн</strong>. Нажмите кнопку ниже, чтобы задать новый пароль.
</p>
</td>
</tr>
<tr>
<td style="padding:28px 36px 8px;text-align:center;">
<a href="${resetUrl}" style="display:inline-block;background-color:#a02121;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:14px 32px;border-radius:12px;">
Задать новый пароль
</a>
</td>
</tr>
<tr>
<td style="padding:20px 36px 0;text-align:center;">
<p style="margin:0 0 8px;font-size:12px;color:#9a938c;">Если кнопка не работает, скопируйте ссылку в браузер:</p>
<p style="margin:0;font-size:12px;color:#a02121;word-break:break-all;">${resetUrl}</p>
</td>
</tr>
<tr>
<td style="padding:16px 36px 0;text-align:center;">
<p style="margin:0;font-size:13px;color:#9a938c;">
Ссылка действительна в течение 1 часа. Если вы не запрашивали восстановление пароля —
просто проигнорируйте это письмо, ваш пароль останется прежним.
</p>
</td>
</tr>
<tr>
<td style="padding:32px 36px 36px;">
<hr style="border:none;border-top:1px solid #ece6e2;margin:0 0 20px;" />
<p style="margin:0;font-size:12px;line-height:1.6;color:#b3ada6;text-align:center;">
Это письмо отправлено автоматически, отвечать на него не нужно.
</p>
</td>
</tr>
</table>
<p style="margin:20px 0 0;font-size:12px;color:#b3ada6;">© ${new Date().getFullYear()} РУСИНВЕСТ. Все права защищены.</p>
</td>
</tr>
</table>
</body>
</html>`;
}

function passwordResetEmailText(resetUrl: string, fullName: string) {
  return `Здравствуйте${fullName ? `, ${fullName}` : ""}!

Мы получили запрос на восстановление пароля к вашей учётной записи в РУСИНВЕСТ Онлайн.
Перейдите по ссылке, чтобы задать новый пароль:

${resetUrl}

Ссылка действительна 1 час. Если вы не запрашивали восстановление пароля — проигнорируйте это письмо.`;
}

/**
 * Отправляет письмо со ссылкой для восстановления пароля через Yandex SMTP.
 * Если SMTP не настроен (например, в локальной разработке), молча пропускает
 * отправку и пишет ссылку в консоль — чтобы не блокировать восстановление.
 */
export async function sendPasswordResetEmail(to: string, resetUrl: string, fullName = "") {
  const transporter = getTransporter();
  if (!transporter) {
    console.warn(`[mailer] SMTP не настроен — ссылка для сброса пароля для ${to}: ${resetUrl}`);
    return { sent: false };
  }

  await transporter.sendMail({
    from: process.env.SMTP_FROM || `РУСИНВЕСТ <${process.env.SMTP_USER}>`,
    to,
    subject: "Восстановление пароля — РУСИНВЕСТ",
    text: passwordResetEmailText(resetUrl, fullName),
    html: passwordResetEmailHtml(resetUrl, fullName),
  });

  return { sent: true };
}

export async function sendMaintenanceReminderEmail(params: {
  to: string;
  vehicleLabel: string;
  taskName: string;
  remainingText: string;
  link: string;
}) {
  const transporter = getTransporter();
  const subject = `Плановое обслуживание — ${params.vehicleLabel}`;
  const text = `Напоминание РУСИНВЕСТ

ТС: ${params.vehicleLabel}
Задача: ${params.taskName}
${params.remainingText}

Открыть карточку: ${params.link}`;
  if (!transporter) {
    console.warn(`[mailer] SMTP не настроен — напоминание ТО для ${params.to}: ${params.link}`);
    return { sent: false };
  }
  const logoUrl = `${getAppUrl()}/logos/rusinvest-logo.png`;
  await transporter.sendMail({
    from: process.env.SMTP_FROM || `РУСИНВЕСТ <${process.env.SMTP_USER}>`,
    to: params.to,
    subject,
    text,
    html: `<!DOCTYPE html><html lang="ru"><body style="margin:0;padding:24px;background:#f2f1ee;font-family:'Segoe UI',Arial,sans-serif;color:#171412">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="padding:24px 28px;border-bottom:1px solid #ece6e2;text-align:center"><img src="${logoUrl}" alt="РУСИНВЕСТ" height="32"/></td></tr>
<tr><td style="padding:28px">
<p style="margin:0 0 8px;font-size:12px;color:#a02121;font-weight:700;letter-spacing:.04em">ПЛАНОВОЕ ОБСЛУЖИВАНИЕ</p>
<h1 style="margin:0 0 12px;font-size:20px">${params.taskName}</h1>
<p style="margin:0 0 8px"><strong>${params.vehicleLabel}</strong></p>
<p style="margin:0 0 20px;color:#5f5952">${params.remainingText}</p>
<a href="${params.link}" style="display:inline-block;background:#a02121;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600">Открыть карточку</a>
</td></tr></table></body></html>`,
  });
  return { sent: true };
}

export async function sendReconciliationActEmail(params: {
  to: string;
  actNumber: string;
  periodLabel: string;
  companyName: string;
  link: string;
  pdf: Uint8Array;
}) {
  const transporter = getTransporter();
  const subject = `Акт сверки ${params.actNumber} — РУСИНВЕСТ`;
  const text = `Акт сверки взаимных расчётов ${params.actNumber}
Период: ${params.periodLabel}
Сторона: ${params.companyName}

Открыть в кабинете: ${params.link}`;
  if (!transporter) {
    console.warn(`[mailer] SMTP не настроен — акт сверки ${params.actNumber} для ${params.to}`);
    return { sent: false };
  }
  const logoUrl = `${getAppUrl()}/logos/rusinvest-logo.png`;
  await transporter.sendMail({
    from: process.env.SMTP_FROM || `РУСИНВЕСТ <${process.env.SMTP_USER}>`,
    to: params.to,
    subject,
    text,
    html: `<!DOCTYPE html><html lang="ru"><body style="margin:0;padding:24px;background:#f2f1ee;font-family:'Segoe UI',Arial,sans-serif;color:#171412">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="padding:24px 28px;border-bottom:1px solid #ece6e2;text-align:center"><img src="${logoUrl}" alt="РУСИНВЕСТ" height="32"/></td></tr>
<tr><td style="padding:28px">
<p style="margin:0 0 8px;font-size:12px;color:#a02121;font-weight:700;letter-spacing:.04em">АКТ СВЕРКИ</p>
<h1 style="margin:0 0 12px;font-size:20px">${params.actNumber}</h1>
<p style="margin:0 0 8px;color:#5f5952">Период: ${params.periodLabel}</p>
<p style="margin:0 0 20px;color:#5f5952">${params.companyName}</p>
<a href="${params.link}" style="display:inline-block;background:#a02121;color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:600">Открыть в кабинете</a>
</td></tr></table></body></html>`,
    attachments: [
      {
        filename: `${params.actNumber}.pdf`,
        content: Buffer.from(params.pdf),
        contentType: "application/pdf",
      },
    ],
  });
  return { sent: true };
}
