/**
 * A one-page gift card for a pilot code, to send to a pilot company.
 * States only what the code does; no prices, no claims.
 */
import jsPDF from 'jspdf';
// Bundled with the admin build, which has no public folder of its own.
import logoUrl from '../../public/invty-logo.png';

export interface GiftCardInput {
  code: string;
  label: string;
  durationDays: number;
  redeemBy: string | null;
  allowedDomain: string | null;
  redeemUrl: string;
}

async function logoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch(logoUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export async function giftCardPdf(input: GiftCardInput): Promise<jsPDF> {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a5', compress: true });
  const w = pdf.internal.pageSize.getWidth();
  const h = pdf.internal.pageSize.getHeight();

  pdf.setFillColor(237, 241, 247);
  pdf.rect(0, 0, w, h, 'F');
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(210, 218, 230);
  pdf.roundedRect(10, 10, w - 20, h - 20, 4, 4, 'FD');

  const logo = await logoDataUrl();
  if (logo) pdf.addImage(logo, 'PNG', 18, 17, 14, 14);
  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  pdf.text('IINVTY GHG Portal', logo ? 36 : 18, 26);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text('Pilot access', logo ? 36 : 18, 31);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(11);
  pdf.setTextColor(30, 41, 59);
  const intro = `This code gives your company IINVTY Premium for ${input.durationDays} days, starting on the day you redeem it.`;
  pdf.text(pdf.splitTextToSize(intro, w - 40), 18, 46);

  pdf.setFillColor(239, 246, 255);
  pdf.setDrawColor(147, 197, 253);
  pdf.roundedRect(18, 56, w - 36, 22, 3, 3, 'FD');
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(22);
  pdf.setTextColor(30, 64, 175);
  pdf.text(input.code, w / 2, 70.5, { align: 'center' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.setTextColor(30, 41, 59);
  let y = 89;
  const line = (text: string) => { pdf.text(pdf.splitTextToSize(text, w - 36), 18, y); y += 6; };
  line('1. Sign up with your work email.');
  pdf.text('2. Open:', 18, y);
  pdf.setTextColor(29, 78, 216);
  pdf.textWithLink(input.redeemUrl.length > 80 ? `${input.redeemUrl.slice(0, 77)}...` : input.redeemUrl, 33, y, { url: input.redeemUrl });
  pdf.setTextColor(30, 41, 59);
  y += 6;
  line('   or enter the code in Settings, Plan & usage.');
  y += 2;
  pdf.setFontSize(9);
  pdf.setTextColor(71, 85, 105);
  const terms = [
    input.redeemBy ? `Redeem by ${longDate(input.redeemBy)}.` : null,
    input.allowedDomain ? `For accounts with an @${input.allowedDomain} email address.` : null,
    'One code, one company. Your data stays yours when the pilot ends.',
  ].filter(Boolean).join(' ');
  pdf.text(pdf.splitTextToSize(terms, w - 36), 18, y);

  pdf.setFontSize(7.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(input.label, 18, h - 15);
  return pdf;
}
