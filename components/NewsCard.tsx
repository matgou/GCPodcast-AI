import React from 'react';
import { ExternalLink } from 'lucide-react';
import { NewsItem } from '../types';

interface NewsCardProps {
  item: NewsItem;
}

export const NewsCard: React.FC<NewsCardProps> = ({ item }) => {
  return (
    <a 
      href={item.uri} 
      target="_blank" 
      rel="noopener noreferrer"
      className="block bg-slate-800 hover:bg-slate-700 transition-colors p-4 rounded-lg border border-slate-700 group"
    >
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-sm font-medium text-blue-100 group-hover:text-blue-300 transition-colors">
            {item.title}
          </h3>
          <p className="text-xs text-slate-400 mt-1">{item.source}</p>
        </div>
        <ExternalLink className="w-4 h-4 text-slate-500 group-hover:text-white" />
      </div>
    </a>
  );
};