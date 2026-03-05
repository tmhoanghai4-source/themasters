
import { ShadowBrain } from "./lib/shadowBrain";
import { GeminiClient, getSystemPrompt } from "./lib/geminiClient";
import { AIMode, Language, Message, Attachment, GroundingSource } from "./types";
import { GenerateContentResponse } from "@google/genai";

const brain = new ShadowBrain();
const client = new GeminiClient();

export function clearChatMemory() {
  brain.clear();
}

export async function* sendMessageStream(
  message: string,
  history: Message[],
  mode: AIMode,
  language: Language,
  attachments: Attachment[] = [],
  signal?: AbortSignal,
  isEcoMode: boolean = false,
  model: string = 'gemini-3-flash-preview'
) {
  brain.addMessage("user", message);
  const context = brain.getContext();

  const systemInstruction = getSystemPrompt(mode, language, context.profile, context.summary, isEcoMode);

  const userParts: any[] = [{ text: message }];
  attachments.forEach(att => {
    if (att.type === 'image') {
      userParts.push({ inlineData: { mimeType: att.mimeType, data: att.data } });
    } else {
      userParts[0].text += `\n\n[File Attachment: ${att.name}]`;
    }
  });

  // Context Pruning: Only send the last 6 messages (3 pairs) to save tokens
  // The ShadowBrain summary already covers the rest
  const prunedRecent = context.recent.slice(-6);

  const contents = prunedRecent.map(msg => ({
    role: msg.role === 'user' ? 'user' : 'model',
    parts: [{ text: msg.content }]
  }));

  contents.push({
    role: 'user',
    parts: userParts
  });

  let fullAssistantResponse = "";
  try {
    const config: any = { 
      systemInstruction,
      tools: [{ googleSearch: {} }]
    };
    
    const stream = client.generateStream(contents, config, mode, signal, model);

    for await (const chunk of stream) {
      if (signal?.aborted) break;
      
      const { text, thought, sources } = chunk;
      fullAssistantResponse += text;

      yield { 
        text, 
        thought, 
        sources 
      };
    }

    brain.addMessage("assistant", fullAssistantResponse);

  } catch (error: any) {
    console.error("TheMaster Core Fatal Error:", error);
    throw error;
  }
}

export async function translateMessage(content: string, targetLanguage: Language): Promise<string> {
  const systemInstruction = "TheMaster Translation Core. Precise. Professional.";
  const contents = [{
    role: 'user',
    parts: [{ text: `Translate following content to ${targetLanguage}. Maintain technical formatting:\n\n${content}` }]
  }];

  try {
    const response = await client.generateResponse(contents, { systemInstruction }, AIMode.FAST);
    return response.text || content;
  } catch {
    return content;
  }
}
