import { useState } from 'react';
import { CookingPot, ListChecks, PieChart, Users, X } from 'lucide-react';
import type { Recipe } from '@/hooks/useRecipes';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { RecipeNutritionDisplay, readRecipeNutrition } from '@/components/RecipeNutritionDisplay';

type Section = 'nutrition' | 'ingredients' | 'preparation';
const sections = [
  { key: 'nutrition', label: 'Informação nutricional', icon: PieChart },
  { key: 'ingredients', label: 'Ingredientes', icon: ListChecks },
  { key: 'preparation', label: 'Modo de preparo', icon: CookingPot },
] as const;

export function RecipeViewerDialog({ recipe, onClose }: { recipe: Recipe; onClose: () => void }) {
  const [section, setSection] = useState<Section | null>(null);
  const [whole, setWhole] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const nutrition = readRecipeNutrition(recipe.nutrition);
  const title = sections.find((item) => item.key === section)?.label;

  return <Dialog open onOpenChange={(open) => !open && onClose()}>
    <DialogContent
      aria-describedby={undefined}
      onOpenAutoFocus={(event) => event.preventDefault()}
      className="recipe-player flex h-dvh max-h-dvh w-screen min-w-0 max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-background p-0 text-foreground shadow-none sm:p-0 [&>button]:right-3 [&>button]:top-3 [&>button]:z-30 [&>button]:flex [&>button]:h-11 [&>button]:w-11 [&>button]:items-center [&>button]:justify-center [&>button]:bg-muted [&>button]:text-foreground [&>button]:opacity-100"
    >
      <header className="shrink-0 border-b border-border px-4 py-4 pr-16 sm:px-6 sm:pr-20">
        <DialogTitle className="break-words text-base leading-snug sm:text-lg">{recipe.name}</DialogTitle>
      </header>
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        <video src={recipe.video_url} controls autoPlay muted playsInline preload="metadata" aria-label={`Vídeo da receita ${recipe.name}`} onError={() => setVideoError(true)} className="h-full w-full object-contain" />
        {videoError && <p role="alert" className="absolute inset-x-4 top-4 rounded-md bg-muted p-3 text-center text-sm">Não foi possível reproduzir o vídeo. Feche e abra a receita novamente.</p>}
        {section && <section id="recipe-viewer-details" aria-label={title} className="absolute inset-x-0 bottom-0 z-20 flex max-h-[70%] min-w-0 flex-col border-t border-border bg-background/95 backdrop-blur-md sm:inset-x-auto sm:bottom-4 sm:right-4 sm:top-4 sm:max-h-none sm:w-96 sm:max-w-[calc(100%-2rem)] sm:rounded-md sm:border">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-2">
            <h2 className="min-w-0 break-words text-sm font-semibold">{title}</h2>
            <Button variant="ghost" size="icon" className="shrink-0" title="Voltar ao vídeo" aria-label="Voltar ao vídeo" onClick={() => setSection(null)}><X className="h-4 w-4" /></Button>
          </div>
          <div className="min-h-0 min-w-0 space-y-4 overflow-x-hidden overflow-y-auto p-4">
            {section === 'nutrition' && (nutrition ? <>
              <Button variant="outline" size="sm" onClick={() => setWhole((value) => !value)}><Users className="h-4 w-4" />{whole ? 'Por porção' : 'Receita inteira'}</Button>
              <RecipeNutritionDisplay nutrition={nutrition} detailed total={whole} />
            </> : <p className="text-sm text-muted-foreground">{recipe.analysis_status === 'analyzing' ? 'Analisando receita…' : 'Informação nutricional ainda não disponível.'}</p>)}
            {section === 'ingredients' && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{recipe.ingredients?.trim() || 'Ingredientes não informados.'}</p>}
            {section === 'preparation' && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{recipe.preparation_method?.trim() || 'Modo de preparo não informado.'}</p>}
          </div>
        </section>}
      </div>
      <footer className="grid shrink-0 grid-cols-3 gap-2 border-t border-border px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
        {sections.map(({ key, label, icon: Icon }) => <Button key={key} variant={section === key ? 'default' : 'outline'} className="h-auto min-h-14 min-w-0 flex-col gap-1 whitespace-normal rounded-md px-2 py-2 text-xs leading-snug sm:flex-row sm:text-sm" aria-pressed={section === key} aria-controls="recipe-viewer-details" onClick={() => setSection((current) => current === key ? null : key)}><Icon className="h-4 w-4" /><span>{label}</span></Button>)}
      </footer>
    </DialogContent>
  </Dialog>;
}