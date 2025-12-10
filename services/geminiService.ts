import { GoogleGenAI, Modality } from "@google/genai";
import { NewsItem, AppSettings } from "../types";

// Helper to decode Base64 to ArrayBuffer (Raw PCM)
const decodeBase64ToArrayBuffer = (base64: string): ArrayBuffer => {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
};

// Helper to decode raw PCM audio data (16-bit, 24kHz, Mono)
export const decodeAudioData = async (
  base64: string,
  audioContext: AudioContext
): Promise<AudioBuffer> => {
  const arrayBuffer = decodeBase64ToArrayBuffer(base64);
  const dataInt16 = new Int16Array(arrayBuffer);
  const sampleRate = 24000;
  const numChannels = 1;
  
  const frameCount = dataInt16.length / numChannels;
  const buffer = audioContext.createBuffer(numChannels, frameCount, sampleRate);

  const channelData = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i++) {
    // Normalize 16-bit integer to float [-1.0, 1.0]
    channelData[i] = dataInt16[i] / 32768.0;
  }
  
  return buffer;
};

// Convert AudioBuffer to MP3 Blob using global lamejs
export const bufferToMp3Blob = (audioBuffer: AudioBuffer): Blob => {
  const channels = 1; // GenAI TTS is usually mono
  const sampleRate = audioBuffer.sampleRate;
  const kbps = 128;
  
  // Access global lamejs loaded via script tag
  // @ts-ignore
  if (!window.lamejs) {
    console.error("Lamejs not loaded");
    throw new Error("Erreur interne : Librairie MP3 non chargée.");
  }

  // @ts-ignore
  const mp3encoder = new window.lamejs.Mp3Encoder(channels, sampleRate, kbps);
  
  // Convert Float32 [-1, 1] to Int16
  const samples = audioBuffer.getChannelData(0);
  const sampleBlock = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    sampleBlock[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
  }

  const mp3Data = [];
  const chunkSize = 1152; // Standard MP3 frame size
  
  for (let i = 0; i < sampleBlock.length; i += chunkSize) {
    const chunk = sampleBlock.subarray(i, i + chunkSize);
    const mp3buf = mp3encoder.encodeBuffer(chunk);
    if (mp3buf.length > 0) {
      mp3Data.push(mp3buf);
    }
  }
  
  const mp3buf = mp3encoder.flush();
  if (mp3buf.length > 0) {
    mp3Data.push(mp3buf);
  }

  return new Blob(mp3Data, { type: 'audio/mp3' });
};

// Initialize GenAI Client
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

/**
 * Step 1: Search for the latest GCP News
 */
export const searchGCPNews = async (topic: string, model: string = "gemini-2.5-flash"): Promise<{ summary: string; sources: NewsItem[] }> => {
  // Updated prompt to specifically target release notes and increase count to 5-10
  const searchPrompt = `
  Agis comme un expert technique Google Cloud.
  TACHE : Effectue une recherche ciblée pour identifier entre 5 et 10 actualités techniques récentes (cette semaine ou semaine dernière).
  Sujet : "${topic}".

  SOURCES OBLIGATOIRES (Check impératif) :
  1. **Google Cloud Release Notes** (https://cloud.google.com/release-notes) : C'est la source de vérité. Cherche les mises à jour "GA" et "Preview" des 7-14 derniers jours.
  2. Google Cloud Blog (https://cloud.google.com/blog/).

  Critères de qualité :
  - Trouve entre 5 et 10 points distincts.
  - Priorise les annonces techniques (nouvelles instances, mises à jour GKE, BigQuery features, Security Command Center) sur les annonces marketing.
  - Si le sujet est "Général", balaie les catégories principales (Compute, Data, AI, Security).
  
  Format de réponse : Liste les points avec leur titre technique et un bref résumé de leur utilité.
  `;

  try {
    const response = await ai.models.generateContent({
      model: model,
      contents: searchPrompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const text = response.text || "Aucune nouvelle trouvée.";
    
    // Extract sources from grounding metadata if available
    const sources: NewsItem[] = [];
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
    
    if (chunks) {
      chunks.forEach((chunk) => {
        if (chunk.web?.uri && chunk.web?.title) {
          sources.push({
            title: chunk.web.title,
            uri: chunk.web.uri,
            source: "Google Search"
          });
        }
      });
    }

    return { summary: text, sources };
  } catch (error) {
    console.error("Error searching news:", error);
    throw new Error("Impossible de récupérer les actualités. Vérifiez votre clé API ou réessayez.");
  }
};

/**
 * Step 2: Generate a Podcast Script from the news
 */
export const generatePodcastScript = async (newsSummary: string, settings?: AppSettings): Promise<string> => {
  const model = settings?.model || "gemini-2.5-flash";
  
  let scriptPrompt = `
    Tu es un Architecte Cloud Senior produisant une veille technique audio hebdomadaire.
    Voici les éléments bruts (issus principalement des Release Notes et du Blog) :
    ${newsSummary}

    Tâche : Écris un script de podcast DÉTAILLÉ et TECHNIQUE en FRANÇAIS.
    Cible : Des professionnels (DevSecOps, SRE, Architectes Solutions) qui veulent savoir ce qui a changé cette semaine en prod.

    Intervenants :
    1. Marc (Architecte Cloud Principal. Expert, voix posée, focus sur l'architecture et la stratégie).
    2. Sophie (Lead Tech / SRE. Pragmatique, focus sur l'implémentation, la sécurité et l'opérabilité).

    Directives STRICTES de contenu :
    - COUVERTURE : Traite entre 5 et 10 news si disponibles. Ne t'arrête pas à 3.
    - SOURCE : Mentionne explicitement si une info vient des "Release Notes" pour donner de la crédibilité.
    - TON : Professionnel, dense et précis. Pas de "fluff" marketing.
    - TECHNIQUE : Utilise le vocabulaire précis (ex: "Passage en GA de...", "Support de telle version de K8s...", "Nouvelle région...").
    - STRUCTURE : 
        1. Intro rapide (Sommaire dense).
        2. Le "Core" : Enchaînement fluide des 5-10 news. Pour les plus importantes, explique l'impact (perf/cost/security). Pour les mineures, une mention rapide suffit ("À noter également...").
        3. Conclusion rapide.

    Format de sortie :
    Dialogue théâtral (Marc: / Sophie:). Pas de didascalies sonores. Uniquement le texte parlé.
  `;

  if (settings?.customInstructions) {
    scriptPrompt += `\n\nINSTRUCTIONS SUPPLÉMENTAIRES IMPORTANTES DE L'UTILISATEUR :\n${settings.customInstructions}`;
  }

  try {
    const response = await ai.models.generateContent({
      model: model,
      contents: scriptPrompt,
    });
    return response.text || "";
  } catch (error) {
    console.error("Error generating script:", error);
    throw new Error("Impossible de générer le script.");
  }
};

/**
 * Step 3: Convert Script to Audio (Multi-speaker TTS)
 */
export const generatePodcastAudio = async (script: string): Promise<string> => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: script }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              {
                speaker: 'Marc', 
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: 'Fenrir' } 
                }
              },
              {
                speaker: 'Sophie',
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: 'Puck' } 
                }
              }
            ]
          }
        }
      }
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error("No audio data received");
    }
    return base64Audio;
  } catch (error) {
    console.error("Error generating audio:", error);
    throw new Error("Impossible de générer l'audio.");
  }
};

/**
 * Step 4: Generate Podcast Cover Image (Nano Banana)
 */
export const generatePodcastCover = async (topic: string): Promise<string | null> => {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            {
              text: `A high quality, cinematic 3D render of a podcast cover art about "${topic}". 
              Visual style: Futuristic, Google Cloud Platform color palette (Blue, Red, Yellow, Green), abstract data streams, server racks, cloud computing, minimalist, 4k resolution. 
              No text on image.`
            },
          ],
        },
        config: {
            imageConfig: {
                aspectRatio: "1:1"
            }
        }
      });
      
      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          const base64EncodeString = part.inlineData.data;
          return `data:image/png;base64,${base64EncodeString}`;
        }
      }
      return null;
    } catch (error) {
      console.error("Error generating image:", error);
      return null;
    }
  };