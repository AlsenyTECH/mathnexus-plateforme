from django.contrib import admin

from .models import Exercice, ReponseExercice, Revision


@admin.register(Exercice)
class ExerciceAdmin(admin.ModelAdmin):
    list_display = ("cle", "titre", "type", "niveau", "savoir_faire", "version")
    list_filter = ("type", "niveau")
    search_fields = ("cle", "titre")


@admin.register(ReponseExercice)
class ReponseExerciceAdmin(admin.ModelAdmin):
    list_display = ("utilisateur", "cle_exercice", "juste", "auto", "cree_le")
    list_filter = ("juste",)


admin.site.register(Revision)
