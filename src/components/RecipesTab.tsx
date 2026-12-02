import { useState } from 'react';
import { Film, FolderPlus, Search, Trash2, Pencil, Scissors, Utensils } from 'lucide-react';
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
import { RecipeNutritionDisplay, readRecipeNutrition } from '@/components/RecipeNutritionDisplay';
import { VideoSegmentsDialog } from '@/components/VideoSegmentsDialog';
import { useRecipes, type Recipe, type RecipeCategory } from '@/hooks/useRecipes';

export function RecipesTab() {
  const library = useRecipes();
  const [importOpen, setImportOpen] = useState(false); const [importKey, setImportKey] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null); const [cutId, setCutId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Recipe | null>(null); const [categoryDelete, setCategoryDelete] = useState<RecipeCategory | null>(null);
  const [categoriesOpen, setCategoriesOpen] = useState(false); const [categoryName, setCategoryName] = useState(''); const [categoryBusy, setCategoryBusy] = useState(false);
  const [search, setSearch] = useState(''); const [category, setCategory] = useState('__all__');
  const openImport = () => { setImportKey((value) => value + 1); setImportOpen(true); };
  const editing = library.recipes.find((recipe) => recipe.id === editingId);
  const filtered = library.recipes.filter((recipe) => (category === '__all__' || (category === '__none__' ? !recipe.category_id : recipe.category_id === category)) && `${recipe.name} ${recipe.ingredients}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')));
  const addCategory = async () => {
    if (!categoryName.trim()) return;
    setCategoryBusy(true);
    try { await library.createCategory(categoryName); setCategoryName(''); toast.success('Categoria criada'); }
    catch (failure) { toast.error(failure instanceof Error ? failure.message : 'Falha ao criar categoria.'); }
    finally { setCategoryBusy(false); }
  };
  return <div className="min-w-0 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-serif text-2xl">Minhas receitas</h2><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => setCategoriesOpen(true)}><FolderPlus className="mr-2 h-4 w-4" />Categorias</Button><Button size="sm" onClick={openImport}><Film className="mr-2 h-4 w-4" />Importar receita</Button></div></div>
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="relative min-w-0"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input aria-label="Buscar receitas" placeholder="Buscar receitas ou ingredientes" className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <Select value={category} onValueChange={setCategory}><SelectTrigger aria-label="Filtrar receitas por categoria"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__all__">Todas as categorias</SelectItem><SelectItem value="__none__">Sem categoria</SelectItem>{library.categories.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select>
    </div>
    {library.error ? <p role="alert" className="text-sm text-destructive">Não foi possível carregar suas receitas. <Button variant="link" onClick={() => library.refresh()}>Tentar novamente</Button></p>
      : library.isLoading ? <ListSkeleton rows={3} /> : !filtered.length ? <EmptyState icon={Utensils} title={library.recipes.length ? 'Nenhuma receita encontrada' : 'Suas receitas'} description="" action={{ label: 'Importar receita', icon: Film, onClick: openImport }} />
      : <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((recipe) => {
          const nutrition = readRecipeNutrition(recipe.nutrition);
          const categoryLabel = library.categories.find((item) => item.id === recipe.category_id)?.name;
          return <article key={recipe.id} className="min-w-0 overflow-hidden rounded-md border border-border bg-card">
            <Button variant="ghost" className="h-auto w-full overflow-hidden rounded-none p-0" aria-label={`Abrir receita ${recipe.name}`} onClick={() => setEditingId(recipe.id)}>
              <LazyVideoPreview videoType="upload" videoUrl={recipe.video_url} objectFit="contain" className="aspect-video w-full bg-muted" />
            </Button>
            <div className="space-y-3 p-4">
              <div className="flex min-w-0 items-start justify-between gap-2"><h3 className="min-w-0 break-words font-semibold">{recipe.name}</h3><Button size="icon" variant="ghost" className="shrink-0" title="Editar receita e ingredientes" onClick={() => setEditingId(recipe.id)}><Pencil className="h-4 w-4" /></Button></div>
              <div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{recipe.source === 'youtube' ? 'YouTube' : 'Instagram'}</Badge>{categoryLabel && <Badge variant="secondary" className="whitespace-normal">{categoryLabel}</Badge>}</div>
              {nutrition ? <RecipeNutritionDisplay nutrition={nutrition} /> : <p className="text-sm text-muted-foreground">{recipe.analysis_status === 'analyzing' ? 'Analisando receita…' : recipe.analysis_status === 'error' ? 'Análise não concluída. Ingredientes preservados.' : recipe.ingredients ? 'Aguardando análise nutricional' : 'Ingredientes não informados'}</p>}
              <div className="flex items-center justify-between border-t border-border pt-2"><Button size="sm" variant="ghost" onClick={() => setCutId(recipe.id)} disabled={recipe.analysis_status === 'analyzing'}><Scissors className="mr-2 h-4 w-4" />Cortar vídeo</Button><Button size="icon" variant="ghost" title="Excluir receita" onClick={() => setDeleting(recipe)} disabled={recipe.analysis_status === 'analyzing'}><Trash2 className="h-4 w-4 text-destructive" /></Button></div>
            </div>
          </article>;
        })}
      </div>}
    <RecipeImportDialog key={importKey} open={importOpen} onOpenChange={setImportOpen} categories={library.categories} createCategory={library.createCategory} onImported={async (id, cut) => { await library.refresh(); if (cut) setCutId(id); else setEditingId(id); }} />
    {editing && <RecipeEditorDialog key={editing.id} recipe={editing} categories={library.categories} onClose={() => setEditingId(null)} onSaved={library.refresh} />}
    <VideoSegmentsDialog resource="recipe" exerciseId={cutId} open={!!cutId} onOpenChange={(open) => !open && setCutId(null)} onSaved={async (ids) => { await library.refresh(); if (ids[0]) setEditingId(ids[0]); }} />
    <Dialog open={categoriesOpen} onOpenChange={setCategoriesOpen}><DialogContent className="flex min-w-0 flex-col overflow-hidden p-0" onOpenAutoFocus={(event) => event.preventDefault()}><DialogHeader className="shrink-0 px-6 pt-6 pr-12"><DialogTitle>Categorias de receitas</DialogTitle></DialogHeader><div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4"><div className="space-y-2"><Label htmlFor="recipe-category-new">Nova categoria</Label><div className="flex min-w-0 gap-2"><Input id="recipe-category-new" value={categoryName} onChange={(event) => setCategoryName(event.target.value)} maxLength={120} placeholder="Ex.: Sobremesas" disabled={categoryBusy} /><Button size="icon" title="Criar categoria" onClick={addCategory} disabled={!categoryName.trim() || categoryBusy}><FolderPlus className="h-4 w-4" /></Button></div></div>{library.categories.map((item) => <div key={item.id} className="flex min-w-0 items-center justify-between gap-2 border-b border-border py-2"><span className="min-w-0 break-words text-sm">{item.name}</span><Button size="icon" variant="ghost" title={`Excluir categoria ${item.name}`} onClick={() => { setCategoriesOpen(false); setCategoryDelete(item); }}><Trash2 className="h-4 w-4" /></Button></div>)}</div><DialogFooter className="shrink-0 border-t border-border px-6 py-3"><Button variant="outline" onClick={() => setCategoriesOpen(false)}>Fechar</Button></DialogFooter></DialogContent></Dialog>
    <ConfirmDeleteDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)} title="Excluir receita?" description="O vídeo, os ingredientes e a análise desta receita serão removidos." onConfirm={async () => { if (!deleting) return; try { await library.deleteRecipe(deleting); setDeleting(null); toast.success('Receita excluída'); } catch { toast.error('Não foi possível excluir a receita.'); } }} />
    <ConfirmDeleteDialog open={!!categoryDelete} onOpenChange={(open) => !open && setCategoryDelete(null)} title="Excluir categoria?" description="As receitas serão mantidas sem categoria." onConfirm={async () => { if (!categoryDelete) return; try { await library.deleteCategory(categoryDelete.id); if (category === categoryDelete.id) setCategory('__all__'); setCategoryDelete(null); toast.success('Categoria excluída'); } catch { toast.error('Não foi possível excluir a categoria.'); } }} />
  </div>;
}