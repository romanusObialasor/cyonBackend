/**
 * Sends onboarding / station assignment credentials to a Station Admin via Brevo HTTPS API
 */
const sendStationAdminEmail = async ({
  to,
  name,
  email,
  password,
  role,
  stationName,
  stationLocation,
  isNewAccount = true,
}) => {
  if (!process.env.BREVO_API_KEY) {
    throw new Error("BREVO_API_KEY is not configured.");
  }

  if (!process.env.SENDER_EMAIL) {
    throw new Error("SENDER_EMAIL is not configured.");
  }

  const appName = process.env.APP_NAME || "CYON Media Repository";
  const loginUrl = `${process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:5173"}/login`;

  const subject = isNewAccount
    ? `${appName} – Your Station Admin Account & Login Details`
    : `${appName} – New Station Assignment (${stationName})`;

  const credentialsBlock = isNewAccount
    ? `
      <tr>
        <td style="padding: 8px 0; color: #555;"><strong>Login Email:</strong></td>
        <td style="padding: 8px 0; color: #111;">${email}</td>
      </tr>
      <tr>
        <td style="padding: 8px 0; color: #555;"><strong>Password:</strong></td>
        <td style="padding: 8px 0; color: #111; font-family: monospace; font-size: 15px;">${password}</td>
      </tr>
    `
    : `
      <tr>
        <td style="padding: 8px 0; color: #555;"><strong>Login Email:</strong></td>
        <td style="padding: 8px 0; color: #111;">${email}</td>
      </tr>
      <tr>
        <td style="padding: 8px 0; color: #555;"><strong>Password:</strong></td>
        <td style="padding: 8px 0; color: #111;">Use your existing account password</td>
      </tr>
    `;

  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
      <div style="background-color: #1e3a8a; color: #ffffff; padding: 20px 24px;">
        <h2 style="margin: 0; font-size: 20px;">${appName}</h2>
        <p style="margin: 4px 0 0; font-size: 13px; opacity: 0.9;">Station Administration Access</p>
      </div>
      <div style="padding: 24px; color: #1f2937; line-height: 1.6;">
        <p style="margin-top: 0;">Hello <strong>${name}</strong>,</p>
        <p>
          You have been assigned by the Superadmin as a <strong>Station Admin</strong> for
          <strong>${stationName}</strong>${stationLocation ? ` (${stationLocation})` : ""}.
        </p>

        <div style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; margin: 20px 0;">
          <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
            <tr>
              <td style="padding: 8px 0; color: #555; width: 150px;"><strong>Assigned Station:</strong></td>
              <td style="padding: 8px 0; color: #111;">${stationName}</td>
            </tr>
            ${
              stationLocation
                ? `<tr>
                    <td style="padding: 8px 0; color: #555;"><strong>Location:</strong></td>
                    <td style="padding: 8px 0; color: #111;">${stationLocation}</td>
                  </tr>`
                : ""
            }
            <tr>
              <td style="padding: 8px 0; color: #555;"><strong>Role:</strong></td>
              <td style="padding: 8px 0; color: #111;">${role}</td>
            </tr>
            ${credentialsBlock}
          </table>
        </div>

        <p style="margin: 24px 0;">
          <a href="${loginUrl}" style="background-color: #1e3a8a; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 6px; font-weight: bold; display: inline-block;">
            Log In to Dashboard
          </a>
        </p>

        <p style="font-size: 13px; color: #6b7280; margin-bottom: 0;">
          Please keep these credentials secure and update your password after logging in if needed.
        </p>
      </div>
    </div>
  `;

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": process.env.BREVO_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      sender: {
        name: appName,
        email: process.env.SENDER_EMAIL,
      },
      to: [{ email: to, name }],
      subject,
      htmlContent,
    }),
    signal: AbortSignal.timeout(10000),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || `Brevo API error (${response.status})`);
  }

  return data;
};

module.exports = { sendStationAdminEmail };
