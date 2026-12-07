export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailAdapter {
  send(message: EmailMessage): Promise<void>;
}

export class ConsoleEmailAdapter implements EmailAdapter {
  public readonly sent: EmailMessage[] = [];

  public async send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
    if (process.env['NODE_ENV'] !== 'test') {
      console.info(`[email] to=${message.to} subject="${message.subject}"`);
    }
    await Promise.resolve();
  }
}
