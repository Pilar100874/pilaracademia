import { useState } from 'react';
import { Film, FolderPlus, Search, Trash2, Pencil, Scissors, Utensils, Tag, Play } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { ConfirmDeleteDialog } from '@/components/ConfirmDeleteDialog';
import { ListSkeleton } from '@/components/ListSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { LazyVideoPreview } from '@/components/LazyVideoPreview';
import { RecipeImportDialog } from '@/components/RecipeImportDialog';
import { RecipeEditorDialog } from '@/components/RecipeEditorDialog';
import { RecipeViewerDialog } from '@/components/RecipeViewerDialog';
import { RecipeNutritionDisplay, readRecipeNutrition } from '@/components/RecipeNutritionDisplay';
import { VideoSegmentsDialog } from '@/components/VideoSegmentsDialog';
import { useRecipes, type Recipe, type RecipeCategory } from '@/hooks/useRecipes';

export function RecipesTab() {
  const library = useRecipes();
  const [importOpen, setImportOpen] = useState(false); const [importKey, setImportKey] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null); const [cutId, setCutId] = useState<string | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Recipe | null>(null); const [categoryDelete, setCategoryDelete] = useState<RecipeCategory | null>(null);
  const [categoriesOpen, setCategoriesOpen] = useState(false); const [categoryName, setCategoryName] = useState(''); const [categoryBusy, setCategoryBusy] = useState(false);
  const [search, setSearch] = useState(''); const [category, setCategory] = useState('__all__');
  const openImport = () => { setImportKey((value) => value + 1); setImportOpen(true); };
  const editing = library.recipes.find((recipe) => recipe.id === editingId);
  const viewing = library.recipes.find((recipe) => recipe.id === viewingId);
  const filtered = library.recipes.filter((recipe) => (category === '__all__' || (category === '__none__' ? !recipe.category_id : recipe.category_id === category)) && `${recipe.name} ${recipe.ingredients}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')));
  const addCategory = async () => {
    if (!categoryName.trim()) return;
    setCategoryBusy(true);
    try { await library.createCategory(categoryName); setCategoryName(''); toast.success('Categoria criada'); }
    catch (failure) { toast.error(failure instanceof Error ? failure.message : 'Falha ao criar categoria.'); }
    finally { setCategoryBusy(false); }
  };
  return <div className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-semibold">Minhas receitas <span className="text-sm font-normal text-muted-foreground">({library.recipes.length})</span></h2><Button size="sm" variant="outline" onClick={openImport}><Film className="mr-2 h-4 w-4" />Importar receita</Button></div>
    <div className="sticky top-[3.25rem] z-20 min-w-0 space-y-2 border-b border-border bg-background py-3">
      <div className="relative min-w-0"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Buscar receitas" placeholder="Buscar receitas ou ingredientes" className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <div className="flex min-w-0 items-center gap-2">
        <Tag className="h-4 w-4 shrink-0 text-muted-foreground" />
        <Select value={category} onValueChange={setCategory}><SelectTrigger className="min-w-0 flex-1" aria-label="Filtrar receitas por categoria"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__all__">Todas as categorias</SelectItem><SelectItem value="__none__">Sem categoria</SelectItem>{library.categories.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select>
        <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0" title="Gerenciar categorias de receitas" onClick={() => setCategoriesOpen(true)}><FolderPlus className="h-4 w-4" /></Button>
      </div>
    </div>
    {library.error ? <p role="alert" className="text-sm text-destructive">Não foi possível carregar suas receitas. <Button variant="link" onClick={() => library.refresh()}>Tentar novamente</Button></p>
      : library.isLoading ? <ListSkeleton rows={3} /> : !filtered.length ? <EmptyState icon={Utensils} title={library.recipes.length ? 'Nenhuma receita encontrada' : 'Suas receitas'} description="" action={{ label: 'Importar receita', icon: Film, onClick: openImport }} />
      : <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {filtered.map((recipe) => {
          const nutrition = readRecipeNutrition(recipe.nutrition);
          const categoryLabel = library.categories.find((item) => item.id === recipe.category_id)?.name;
          return <article key={recipe.id} className="group flex min-w-0 flex-col overflow-hidden rounded-md border border-border bg-card transition-colors">
            <div className="relative flex h-48 w-full shrink-0 items-center justify-center overflow-hidden bg-muted/40 p-2 sm:h-52 sm:p-3 lg:h-56">
              <LazyVideoPreview videoType="upload" videoUrl={recipe.video_url} objectFit="contain" className="pointer-events-none h-full w-full" />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2 p-2.5">
              <div className="flex min-w-0 items-start gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="break-words text-sm font-semibold leading-tight" title={recipe.name}>{recipe.name}</h3>
                  <div className="flex flex-wrap gap-1"><Badge variant="outline" className="px-1.5 py-0.5 text-[10px]">{recipe.source === 'youtube' ? 'YouTube' : 'Instagram'}</Badge>{categoryLabel && <Badge variant="secondary" className="max-w-full whitespace-normal px-1.5 py-0.5 text-[10px]">{categoryLabel}</Badge>}</div>
                </div>
                <div className="-mr-1 -mt-1 flex shrink-0 flex-col">
                  <Button size="icon" className="mb-1 h-9 w-9 rounded-full" title="Reproduzir receita" aria-label={`Reproduzir receita ${recipe.name}`} onClick={() => setViewingId(recipe.id)}><Play className="h-4 w-4 fill-current" /></Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8" title="Marcar receitas do vídeo (início e fim)" onClick={() => setCutId(recipe.id)} disabled={recipe.analysis_status === 'analyzing'}><Scissors className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8" title="Editar receita e ingredientes" onClick={() => setEditingId(recipe.id)}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:text-destructive" title="Excluir receita" onClick={() => setDeleting(recipe)} disabled={recipe.analysis_status === 'analyzing'}><Trash2 className="h-3.5 w-3.5" /></Button>
                </div>
              </div>
              {nutrition ? <RecipeNutritionDisplay nutrition={nutrition} compact /> : <p className="break-words text-xs text-muted-foreground">{recipe.analysis_status === 'analyzing' ? 'Analisando receita…' : recipe.analysis_status === 'error' ? 'Análise não concluída. Ingredientes preservados.' : recipe.ingredients ? 'Aguardando análise nutricional' : 'Ingredientes não informados'}</p>}
            </div>
          </article>;
        })}
      </div>}
    <RecipeImportDialog key={importKey} open={importOpen} onOpenChange={setImportOpen} categories={library.categories} createCategory={library.createCategory} onImported={async (id, cut) => { await library.refresh(); if (cut) setCutId(id); else setEditingId(id); }} />
    {editing && <RecipeEditorDialog key={editing.id} recipe={editing} categories={library.categories} onClose={() => setEditingId(null)} onSaved={library.refresh} />}
    {viewing && <RecipeViewerDialog key={viewing.id} recipe={viewing} onClose={() => setViewingId(null)} />}
    <VideoSegmentsDialog resource="recipe" exerciseId={cutId} open={!!cutId} onOpenChange={(open) => !open && setCutId(null)} onSaved={async (ids) => { await library.refresh(); if (ids[0]) setEditingId(ids[0]); }} />
    <Dialog open={categoriesOpen} onOpenChange={setCategoriesOpen}><DialogContent className="flex min-w-0 flex-col overflow-hidden p-0" onOpenAutoFocus={(event) => event.preventDefault()}><DialogHeader className="shrink-0 px-6 pt-6 pr-12"><DialogTitle>Categorias de receitas</DialogTitle></DialogHeader><div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4"><div className="space-y-2"><Label htmlFor="recipe-category-new">Nova categoria</Label><div className="flex min-w-0 gap-2"><Input id="recipe-category-new" value={categoryName} onChange={(event) => setCategoryName(event.target.value)} maxLength={120} placeholder="Ex.: Sobremesas" disabled={categoryBusy} /><Button size="icon" title="Criar categoria" onClick={addCategory} disabled={!categoryName.trim() || categoryBusy}><FolderPlus className="h-4 w-4" /></Button></div></div>{library.categories.map((item) => <div key={item.id} className="flex min-w-0 items-center justify-between gap-2 border-b border-border py-2"><span className="min-w-0 break-words text-sm">{item.name}</span><Button size="icon" variant="ghost" title={`Excluir categoria ${item.name}`} onClick={() => { setCategoriesOpen(false); setCategoryDelete(item); }}><Trash2 className="h-4 w-4" /></Button></div>)}</div><DialogFooter className="shrink-0 border-t border-border px-6 py-3"><Button variant="outline" onClick={() => setCategoriesOpen(false)}>Fechar</Button></DialogFooter></DialogContent></Dialog>
    <ConfirmDeleteDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)} title="Excluir receita?" description="O vídeo, os ingredientes e a análise desta receita serão removidos." onConfirm={async () => { if (!deleting) return; try { await library.deleteRecipe(deleting); setDeleting(null); toast.success('Receita excluída'); } catch { toast.error('Não foi possível excluir a receita.'); } }} />
    <ConfirmDeleteDialog open={!!categoryDelete} onOpenChange={(open) => !open && setCategoryDelete(null)} title="Excluir categoria?" description="As receitas serão mantidas sem categoria." onConfirm={async () => { if (!categoryDelete) return; try { await library.deleteCategory(categoryDelete.id); if (category === categoryDelete.id) setCategory('__all__'); setCategoryDelete(null); toast.success('Categoria excluída'); } catch { toast.error('Não foi possível excluir a categoria.'); } }} />
  </div>;
}