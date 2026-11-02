import mongoose, { Document, Schema } from 'mongoose';

interface IMessage {
  role: string;
  content: string;
  images?: string[];
  files?: Array<{
    name: string;
    content: string;
    previewUrl?: string;
    mimeType?: string;
  }>;
  plugins?: Array<{ id: string; name: string }>;
  timestamp: number;
  isVoiceMessage?: boolean;
}

interface IChat extends Document {
  name: string;
  messages: IMessage[];
  userId: string;
  projectId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ChatSchema: Schema<IChat> = new Schema(
  {
    name: { type: String, required: true },
    messages: [
      {
        role: { type: String, required: true },
        content: { type: String, required: true },
        images: { type: [String], default: undefined },
        files: {
          type: [
            {
              name: String,
              content: String,
              previewUrl: String,
              mimeType: String,
            },
          ],
          default: undefined,
        },
        plugins: {
          type: [{ id: String, name: String }],
          default: undefined,
        },
        timestamp: { type: Number, required: true },
        isVoiceMessage: { type: Boolean, default: false },
      },
    ],
    userId: { type: String, required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project' },
  },
  { timestamps: true },
);

const Chat = mongoose.models.Chat || mongoose.model<IChat>('Chat', ChatSchema);

export default Chat;
