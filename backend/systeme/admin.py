from django.contrib import admin

from .models import JournalTache, Rappel


@admin.register(JournalTache)
class JournalTacheAdmin(admin.ModelAdmin):
    list_display = ("nom", "debut", "fin", "statut", "resume")
    list_filter = ("nom", "statut")
    readonly_fields = ("nom", "debut", "fin", "statut", "resume")


@admin.register(Rappel)
class RappelAdmin(admin.ModelAdmin):
    list_display = ("utilisateur", "type", "texte", "cree_le", "lu_le")
    list_filter = ("type",)
