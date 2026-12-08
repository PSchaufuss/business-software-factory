<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('inquiries', function (Blueprint $table) {
            $table->string('solution_types_other', 500)->nullable();
            $table->string('intended_users_other', 500)->nullable();
            $table->string('capabilities_other', 500)->nullable();
            $table->string('starting_point_other', 500)->nullable();
            $table->string('hosting_other', 500)->nullable();
            $table->string('maintenance_other', 500)->nullable();
            $table->json('clarifications')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('inquiries', function (Blueprint $table) {
            $table->dropColumn([
                'solution_types_other', 'intended_users_other', 'capabilities_other',
                'starting_point_other', 'hosting_other', 'maintenance_other', 'clarifications',
            ]);
        });
    }
};
