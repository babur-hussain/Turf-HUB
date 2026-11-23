export function renderBaseEmailHtml(params: {
  title: string;
  preheader?: string;
  bodyContentHtml: string;
  actionButton?: { text: string; url: string };
  unsubscribeUrl?: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${params.title}</title>
  <style>
    body { margin: 0; padding: 0; background-color: #f4f6f8; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1f2937; }
    .container { max-width: 600px; margin: 30px auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.06); }
    .header { background-color: #10b981; padding: 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 24px; font-weight: 700; letter-spacing: -0.5px; }
    .content { padding: 32px 24px; line-height: 1.6; }
    .btn { display: inline-block; background-color: #10b981; color: #ffffff !important; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-weight: 600; margin-top: 20px; }
    .footer { padding: 20px 24px; background-color: #f9fafb; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; text-align: center; }
    .footer a { color: #10b981; text-decoration: none; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>TurfHub</h1>
    </div>
    <div class="content">
      <h2 style="margin-top:0; color:#111827; font-size:20px;">${params.title}</h2>
      ${params.bodyContentHtml}
      ${
        params.actionButton
          ? `<div style="text-align: center; margin: 25px 0;">
               <a href="${params.actionButton.url}" class="btn" target="_blank">${params.actionButton.text}</a>
             </div>`
          : ''
      }
    </div>
    <div class="footer">
      <p style="margin: 0 0 8px 0;">This is an automated notification from TurfHub.</p>
      ${
        params.unsubscribeUrl
          ? `<p style="margin: 0;"><a href="${params.unsubscribeUrl}">Unsubscribe from daily digest</a></p>`
          : ''
      }
    </div>
  </div>
</body>
</html>`;
}
