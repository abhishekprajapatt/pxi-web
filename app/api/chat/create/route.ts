import Chat from '@/models/Chat';
import connectDB from '@/database/db';
import { getUserIdFromRequest } from '@/lib/api/auth';
import Project from '@/models/Project';
import { NextRequest, NextResponse } from 'next/server';

interface ApiResponse {
  success: boolean;
  message?: string;
  error?: string;
  data?: { _id: string };
}

export async function POST(
  req: NextRequest,
): Promise<NextResponse<ApiResponse>> {
  try {
    const userId = await getUserIdFromRequest(req);
    if (!userId) {
      return NextResponse.json({
        success: false,
        message: 'User not authenticated',
      });
    }

    const db = await connectDB();
    if (!db) {
      return NextResponse.json(
        {
          success: false,
          message: 'Database unavailable; authenticated chat was not created',
        },
        { status: 503 },
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      projectId?: string;
    };
    let projectId: string | undefined;
    if (body.projectId) {
      const project = await Project.findOne({
        _id: body.projectId,
        ownerId: userId,
      }).select('_id');
      if (!project) {
        return NextResponse.json(
          { success: false, message: 'Project not found' },
          { status: 404 },
        );
      }
      projectId = project._id.toString();
      const existingChat = await Chat.findOne({ userId, projectId });
      if (existingChat) {
        return NextResponse.json({
          success: true,
          message: 'Project chat loaded',
          data: { _id: existingChat._id.toString() },
        });
      }
    }

    const chatData = {
      userId,
      messages: [],
      name: 'New Chat',
      ...(projectId ? { projectId } : {}),
    };

    const newChat = await Chat.create(chatData);
    return NextResponse.json({
      success: true,
      message: 'Chat created',
      data: { _id: newChat._id.toString() },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message });
  }
}
