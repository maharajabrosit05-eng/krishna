import { Component, inject, signal, ElementRef, ViewChild, AfterViewChecked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ChatbotService } from '../../../../shared/services/chatbot.service';

interface Message {
  sender: 'user' | 'ai';
  text: string;
}

@Component({
  selector: 'app-chatbot',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './chatbot.component.html',
  styleUrls: ['./chatbot.component.scss']
})
export class ChatbotComponent implements AfterViewChecked {
  readonly chatbotService = inject(ChatbotService);

  @ViewChild('scrollContainer') private scrollContainer!: ElementRef;

  userMessage = signal<string>('');
  isLoading = signal<boolean>(false);
  messages = signal<Message[]>([
    { sender: 'ai', text: 'Hello! I am your Smart POS Assistant. Ask me anything about orders, items, sales, or general chitchat.' }
  ]);

  private shouldScroll = false;

  ngAfterViewChecked() {
    if (this.shouldScroll) {
      this.scrollToBottom();
      this.shouldScroll = false;
    }
  }

  toggleChatbot() {
    this.chatbotService.toggle();
  }

  sendMessage() {
    const text = this.userMessage().trim();
    if (!text || this.isLoading()) return;

    // Add user message
    this.messages.update(prev => [...prev, { sender: 'user', text }]);
    this.userMessage.set('');
    this.isLoading.set(true);
    this.shouldScroll = true;

    // Send query to API
    this.chatbotService.askQuestion(text).subscribe({
      next: (response) => {
        this.isLoading.set(false);
        
        // Show API key switching messages if any occurred in backend
        if (response.rotationLogs && response.rotationLogs.length > 0) {
          response.rotationLogs.forEach(log => {
            this.messages.update(prev => [...prev, { sender: 'ai', text: `🔄 ${log}` }]);
          });
        }

        this.messages.update(prev => [...prev, { sender: 'ai', text: response.answer }]);
        this.shouldScroll = true;
      },
      error: (err) => {
        this.isLoading.set(false);
        let errorMsg = 'Oops! Something went wrong while connecting to the AI service.';
        if (err.status === 0) {
          errorMsg = 'Cannot reach backend. Please verify that the AI Testing Backend server is running locally on port 5218.';
        } else if (err.error?.error) {
          errorMsg = `API Error: ${err.error.error}`;
        }
        this.messages.update(prev => [...prev, { sender: 'ai', text: errorMsg }]);
        this.shouldScroll = true;
      }
    });
  }

  private scrollToBottom(): void {
    try {
      this.scrollContainer.nativeElement.scrollTop = this.scrollContainer.nativeElement.scrollHeight;
    } catch (err) {}
  }
}
