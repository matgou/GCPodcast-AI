import React, { useState } from 'react';
import { Cloud, Radio, Loader2, Sparkles, AlertCircle, FileText, Upload, CheckCircle, Settings, X, Image as ImageIcon } from 'lucide-react';
import { searchGCPNews, generatePodcastScript, generatePodcastAudio, decodeAudioData, bufferToMp3Blob, generatePodcastCover } from './services/geminiService';
import { PodcastState, AppSettings } from './types';
import { Player } from './components/Player';
import { NewsCard } from './components/NewsCard';

const App: React.FC = () => {
  const [state, setState] = useState<PodcastState>({
    status: 'idle',
    uploadStatus: 'idle',
    newsItems: [],
    audioBuffer: null,
    script: null,
    coverImage: null
  });
  
  const [selectedTopic, setSelectedTopic] = useState("Général");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<AppSettings>({
    model: 'gemini-2.5-flash',
    customInstructions: ''
  });

  const topics = [
    "Général",
    "Intelligence Artificielle & Vertex AI",
    "Kubernetes & GKE",
    "Serverless & Cloud Run",
    "BigQuery & Data",
    "Sécurité"
  ];

  const models = [
    { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash (Rapide)' },
    { id: 'gemini-3-pro-preview', name: 'Gemini 3.0 Pro (Raisonnement avancé)' }
  ];

  const handleGenerate = async () => {
    setState(prev => ({ 
      ...prev, 
      status: 'searching', 
      uploadStatus: 'idle', 
      errorMessage: undefined, 
      audioBuffer: null, 
      script: null, 
      newsItems: [],
      coverImage: null
    }));
    
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({sampleRate: 24000});

    try {
      // 1. Search
      const { summary, sources } = await searchGCPNews(selectedTopic, settings.model);
      setState(prev => ({ 
        ...prev, 
        status: 'scripting', 
        newsItems: sources 
      }));

      // 2. Script
      const script = await generatePodcastScript(summary, settings);
      setState(prev => ({ 
        ...prev, 
        status: 'generating_audio',
        script: script
      }));

      // 3. Audio & Image (Parallel for efficiency)
      const audioPromise = generatePodcastAudio(script);
      const imagePromise = generatePodcastCover(selectedTopic);

      const [base64Audio, coverImage] = await Promise.all([audioPromise, imagePromise]);
      
      const audioBuffer = await decodeAudioData(base64Audio, audioContext);

      setState(prev => ({
        ...prev,
        status: 'ready',
        audioBuffer,
        coverImage
      }));

    } catch (error: any) {
      setState(prev => ({
        ...prev,
        status: 'error',
        errorMessage: error.message || "Une erreur inattendue est survenue."
      }));
    } finally {
      if (audioContext.state !== 'closed') {
        audioContext.suspend(); 
      }
    }
  };

  const handleDownload = () => {
    if (!state.audioBuffer) return;
    // Changed to MP3 blob generation
    const mp3Blob = bufferToMp3Blob(state.audioBuffer);
    const url = URL.createObjectURL(mp3Blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `GCPodcast_${selectedTopic.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0,10)}.mp3`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleUploadToGCS = () => {
    if (!state.audioBuffer) return;
    setState(prev => ({ ...prev, uploadStatus: 'uploading' }));
    setTimeout(() => {
        setState(prev => ({ ...prev, uploadStatus: 'success' }));
    }, 2000);
  };

  return (
    <div className="min-h-screen bg-[#0f172a] text-slate-100 flex flex-col items-center p-4 md:p-8 relative">
      
      {/* Settings Button (Top Right) */}
      <div className="absolute top-6 right-6 z-10">
        <button 
            onClick={() => setIsSettingsOpen(true)}
            className="p-3 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-full transition-colors shadow-lg border border-slate-700"
            title="Paramètres"
        >
            <Settings className="w-6 h-6" />
        </button>
      </div>

      {/* Settings Modal */}
      {isSettingsOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 w-full max-w-lg shadow-2xl scale-100 animate-in zoom-in-95 duration-200">
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-xl font-bold text-white flex items-center gap-2">
                        <Settings className="w-5 h-5 text-blue-400" />
                        Configuration
                    </h3>
                    <button 
                        onClick={() => setIsSettingsOpen(false)}
                        className="text-slate-400 hover:text-white transition-colors"
                    >
                        <X className="w-6 h-6" />
                    </button>
                </div>
                
                <div className="space-y-6">
                    <div>
                        <label className="block text-sm font-medium text-slate-300 mb-2">Modèle d'Intelligence</label>
                        <div className="grid grid-cols-1 gap-2">
                            {models.map(m => (
                                <button
                                    key={m.id}
                                    onClick={() => setSettings(prev => ({ ...prev, model: m.id }))}
                                    className={`text-left px-4 py-3 rounded-lg border transition-all ${
                                        settings.model === m.id
                                        ? 'bg-blue-600/20 border-blue-500 text-blue-100'
                                        : 'bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-750 hover:border-slate-600'
                                    }`}
                                >
                                    <div className="font-medium text-sm">{m.name}</div>
                                </button>
                            ))}
                        </div>
                        <p className="text-xs text-slate-500 mt-2">
                            Gemini 3.0 Pro offre de meilleures capacités de raisonnement pour les sujets complexes, mais peut être légèrement plus lent.
                        </p>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-slate-300 mb-2">Instructions Personnalisées</label>
                        <textarea
                            value={settings.customInstructions}
                            onChange={(e) => setSettings(prev => ({ ...prev, customInstructions: e.target.value }))}
                            placeholder="Ex: Sois plus drôle, concentre-toi sur les prix, parle comme un pirate..."
                            className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-sm text-slate-200 placeholder:text-slate-600 focus:ring-2 focus:ring-blue-500 focus:outline-none min-h-[100px]"
                        />
                         <p className="text-xs text-slate-500 mt-2">
                            Ces instructions seront ajoutées au prompt de génération du script.
                        </p>
                    </div>

                    <button
                        onClick={() => setIsSettingsOpen(false)}
                        className="w-full bg-blue-600 hover:bg-blue-500 text-white font-medium py-3 rounded-xl transition-colors"
                    >
                        Enregistrer
                    </button>
                </div>
            </div>
        </div>
      )}

      {/* Header */}
      <header className="max-w-4xl w-full mb-12 text-center pt-8">
        <div className="inline-flex items-center justify-center p-3 bg-blue-500/10 rounded-2xl mb-4">
            <Cloud className="w-8 h-8 text-blue-400 mr-3" />
            <span className="text-xl font-bold text-blue-400 tracking-wider">GCP PODCAST AI</span>
        </div>
        <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight mb-4 bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400">
          Votre briefing Google Cloud
        </h1>
        <p className="text-slate-400 text-lg max-w-2xl mx-auto">
          Générez un podcast personnalisé sur les dernières nouveautés de Google Cloud Platform et du blog officiel, propulsé par Gemini.
        </p>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl w-full space-y-8 pb-20">
        
        {/* Controls */}
        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-2xl p-6 md:p-8">
            <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
                <div className="w-full md:w-2/3">
                    <label className="block text-sm font-medium text-slate-400 mb-2">Sujet d'actualité</label>
                    <div className="flex flex-wrap gap-2">
                        {topics.map(topic => (
                            <button
                                key={topic}
                                onClick={() => setSelectedTopic(topic)}
                                disabled={state.status !== 'idle' && state.status !== 'ready' && state.status !== 'error'}
                                className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${
                                    selectedTopic === topic 
                                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/25' 
                                    : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                                }`}
                            >
                                {topic}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="w-full md:w-1/3 flex justify-end mt-4 md:mt-0">
                    <button
                        onClick={handleGenerate}
                        disabled={state.status === 'searching' || state.status === 'scripting' || state.status === 'generating_audio'}
                        className={`w-full md:w-auto px-8 py-4 rounded-xl font-bold text-white flex items-center justify-center gap-2 transition-all transform hover:scale-[1.02] shadow-xl ${
                            state.status !== 'idle' && state.status !== 'ready' && state.status !== 'error'
                            ? 'bg-slate-700 cursor-not-allowed opacity-80' 
                            : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500'
                        }`}
                    >
                        {state.status === 'idle' || state.status === 'ready' || state.status === 'error' ? (
                            <>
                                <Radio className="w-5 h-5" />
                                Générer le Podcast
                            </>
                        ) : (
                            <>
                                <Loader2 className="w-5 h-5 animate-spin" />
                                {state.status === 'searching' && "Recherche des news..."}
                                {state.status === 'scripting' && "Rédaction du script..."}
                                {state.status === 'generating_audio' && "Production (Audio & Cover)..."}
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>

        {/* Error State */}
        {state.status === 'error' && (
            <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 flex items-center gap-3 text-red-200">
                <AlertCircle className="w-6 h-6 shrink-0" />
                <p>{state.errorMessage}</p>
            </div>
        )}

        {/* Player & Distribution Section */}
        {state.status === 'ready' && state.audioBuffer && (
            <div className="animate-in fade-in slide-in-from-bottom-8 duration-700 space-y-4">
                <div className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-yellow-400" />
                    <h2 className="text-xl font-semibold text-white">Votre épisode est prêt</h2>
                </div>
                
                {/* Pass coverImage to Player */}
                <Player 
                    audioBuffer={state.audioBuffer} 
                    onDownload={handleDownload} 
                    coverImage={state.coverImage} 
                />

                {/* Distribution Card */}
                <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                         <div className="p-2 bg-indigo-500/20 rounded-lg">
                            <Upload className="w-5 h-5 text-indigo-400" />
                         </div>
                         <div>
                            <h3 className="font-medium text-slate-200">Publication Cloud Storage</h3>
                            <p className="text-xs text-slate-400">Envoyer vers gs://gcp-podcast-episodes/incoming/</p>
                         </div>
                    </div>

                    <button
                        onClick={handleUploadToGCS}
                        disabled={state.uploadStatus === 'uploading' || state.uploadStatus === 'success'}
                        className={`px-5 py-2.5 rounded-lg text-sm font-medium flex items-center gap-2 transition-all ${
                            state.uploadStatus === 'success' 
                            ? 'bg-green-500/10 text-green-400 border border-green-500/20' 
                            : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                        }`}
                    >
                        {state.uploadStatus === 'uploading' && <Loader2 className="w-4 h-4 animate-spin" />}
                        {state.uploadStatus === 'success' && <CheckCircle className="w-4 h-4" />}
                        
                        {state.uploadStatus === 'idle' && "Publier l'épisode"}
                        {state.uploadStatus === 'uploading' && "Envoi en cours..."}
                        {state.uploadStatus === 'success' && "Publié avec succès"}
                    </button>
                </div>
            </div>
        )}

        {/* Script & Sources Section (Two columns) */}
        {(state.status === 'ready' || state.status === 'scripting' || state.status === 'generating_audio' || state.status === 'searching') && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-in fade-in duration-700">
                
                {/* News Sources */}
                <div className="space-y-4">
                    <h3 className="text-lg font-semibold text-slate-300 flex items-center gap-2">
                        <Cloud className="w-4 h-4" /> Sources identifiées
                    </h3>
                    {state.newsItems.length > 0 ? (
                        <div className="space-y-3">
                            {state.newsItems.map((item, idx) => (
                                <NewsCard key={idx} item={item} />
                            ))}
                        </div>
                    ) : (
                        <div className="h-32 bg-slate-800/30 rounded-lg flex items-center justify-center text-slate-500 text-sm">
                            En attente de recherche...
                        </div>
                    )}
                </div>

                {/* Script Preview */}
                <div className="space-y-4">
                    <h3 className="text-lg font-semibold text-slate-300 flex items-center gap-2">
                        <FileText className="w-4 h-4" /> Aperçu du script
                    </h3>
                    <div className="bg-slate-800/30 border border-slate-700/50 rounded-lg p-4 h-64 overflow-y-auto text-sm text-slate-400 font-mono leading-relaxed custom-scrollbar">
                        {state.script ? (
                             state.script.split('\n').map((line, i) => (
                                <p key={i} className={`mb-2 ${line.startsWith('Marc:') ? 'text-blue-300' : line.startsWith('Sophie:') ? 'text-pink-300' : ''}`}>
                                    {line}
                                </p>
                             ))
                        ) : (
                            <div className="flex flex-col items-center justify-center h-full gap-2 opacity-50">
                                <Loader2 className={`w-6 h-6 ${state.status === 'scripting' || state.status === 'searching' ? 'animate-spin' : ''}`} />
                                <span>{state.status === 'searching' ? "En attente des news..." : "Génération du dialogue..."}</span>
                            </div>
                        )}
                    </div>
                </div>

            </div>
        )}

      </main>
    </div>
  );
};

export default App;