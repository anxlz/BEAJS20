import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import type { EmailSubjectEnum } from '../enum/email.enum.js';
import { EmailService } from '../service/email.service.js';
import { verifyEmailTemplate } from '../utils/email.template.js';

interface ISendCode {
  subject: EmailSubjectEnum;
  to: string;
  code: number;
}

@Injectable()
export class EmailEvent {
  private readonly emitter = new EventEmitter();

  constructor(private readonly emailService: EmailService) {
    // Send In Background
    this.emitter.on('sendEmail', async ({ subject, to, code }: ISendCode) => {
      try {
        const title = subject.replaceAll('_', ' ');
        await this.emailService.sendEmail({
          to,
          subject: title,
          html: verifyEmailTemplate({ title, code }),
        });
      } catch (error) {
        Logger.error(
          error instanceof Error ? error.message : String(error),
          'EmailEvent',
        );
      }
    });
  }

  sendCode(data: ISendCode): void {
    this.emitter.emit('sendEmail', data);
  }
}
