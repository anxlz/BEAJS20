import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';

@Injectable()
export class EmailService {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(private readonly configService: ConfigService) {
    const user = this.configService.get<string>('EMAIL');
    const pass = this.configService.get<string>('EMAIL_PASSWORD');
    const host = this.configService.get<string>('EMAIL_HOST');

    this.from = `"E-Commerce" <${user ?? 'no-reply@ecommerce.local'}>`;
    // Gmail Or Custom Host
    this.transporter = nodemailer.createTransport({
      ...(host
        ? {
            host,
            port: Number(this.configService.get<string>('EMAIL_PORT', '587')),
          }
        : { service: 'gmail' }),
      ...(user && pass ? { auth: { user, pass } } : {}),
    });
  }

  async sendEmail({
    to,
    subject,
    html,
  }: {
    to: string;
    subject: string;
    html: string;
  }) {
    if (!to?.length) {
      throw new BadRequestException('Invalid recipients');
    }
    return await this.transporter.sendMail({
      from: this.from,
      to,
      subject,
      html,
    });
  }
}
