export const verifyEmailTemplate = ({
  title,
  code,
}: {
  title: string;
  code: number;
}): string => {
  return `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px">
  <h2>${title}</h2>
  <p>Your verification code is:</p>
  <h1 style="letter-spacing:6px">${code}</h1>
  <p>This code expires in 2 minutes.</p>
</div>`;
};
