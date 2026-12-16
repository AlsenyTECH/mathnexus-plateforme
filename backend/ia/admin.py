from django.contrib import admin

from .models import AccordIA, PropositionIA

admin.site.register(AccordIA)


@admin.register(PropositionIA)
class PropositionIAAdmin(admin.ModelAdmin):
    list_display = ("cree_le", "demandee_par", "modele", "reussie", "jetons_entree", "jetons_sortie")
    list_filter = ("reussie", "modele")
