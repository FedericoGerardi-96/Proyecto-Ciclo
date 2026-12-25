import { Module } from '@nestjs/common';
import { AppConfig } from '../../config/app-config.service.js';
import { Mailer } from './mailer.js';
import { SimulatedMailer, UnavailableMailer } from './simulated-mailer.js';

@Module({
  providers: [
    {
      provide: Mailer,
      inject: [AppConfig],
      useFactory: (config: AppConfig): Mailer =>
        config.isProduction
          ? new UnavailableMailer()
          : new SimulatedMailer(config.mailOutboxFile),
    },
  ],
  exports: [Mailer],
})
export class MailModule {}
