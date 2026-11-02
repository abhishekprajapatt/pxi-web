import Chat from '@/models/Chat';
import connectDB from '@/database/db';
import { getUserIdFromRequest } from '@/lib/api/auth';
import { NextRequest, NextResponse } from 'next/server';

interface DeleteChatRequestBody {
  chatId: string;
}

interface ApiResponse {
  success: boolean;
  message?: string;
  error?: string;
}

export async function POST(
  req: NextRequest,
): Promise<NextResponse<ApiResponse>> {
  try {
    console.log('[DELETE] POST Request received');
    const authHeader = req.headers.get('Authorization');
    console.log('[DELETE] Auth header present:', !!authHeader);

    const userId = await getUserIdFromRequest(req);
    console.log('[DELETE] User ID extracted:', !!userId);

    const { chatId }: DeleteChatRequestBody = await req.json();

    if (!userId) {
      console.error('[DELETE] User not authenticated - userId is falsy');
      return NextResponse.json(
        {
          success: false,
          message: 'User not authenticated',
        },
        { status: 401 },
      );
    }

    if (!chatId) {
      return NextResponse.json(
        { success: false, message: 'Missing chatId' },
        { status: 400 },
      );
    }

    if (
      chatId.startsWith('temp_') ||
      chatId.startsWith('local_') ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        chatId,
      )
    ) {
      return NextResponse.json({
        success: true,
        message: 'Local chat deleted',
      });
    }

    const db = await connectDB();
    if (!db) {
      return NextResponse.json(
        { success: false, message: 'Database unavailable' },
        { status: 503 },
      );
    }

    const deleteResult = await Chat.deleteOne({ _id: chatId, userId });
    if (deleteResult.deletedCount === 0) {
      return NextResponse.json(
        { success: false, message: 'Chat not found' },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, message: 'Chat Deleted' });
  } catch (error: any) {
    console.error('[DELETE] Error:', error.message);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }
}

export async function DELETE(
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

    const url = new URL(req.url);
    const chatId = url.searchParams.get('id');

    if (!chatId) {
      return NextResponse.json({
        success: false,
        message: 'Missing chatId parameter',
      });
    }

    const db = await connectDB();
    if (!db) {
      return NextResponse.json(
        { success: false, message: 'Database unavailable' },
        { status: 503 },
      );
    }

    const deleteResult = await Chat.deleteOne({ _id: chatId, userId });
    if (deleteResult.deletedCount === 0) {
      return NextResponse.json(
        { success: false, message: 'Chat not found' },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, message: 'Chat Deleted' });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }
}
