<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('inquiries', function (Blueprint $table) {
            $table->id();
            $table->string('business_name', 160);
            $table->string('contact_name', 120);
            $table->string('email', 254);
            $table->string('phone', 25);
            $table->string('cvr', 8)->nullable();
            $table->text('description');
            $table->json('solution_types');
            $table->json('intended_users');
            $table->json('capabilities');
            $table->string('starting_point', 20);
            $table->string('hosting', 20);
            $table->string('maintenance', 20);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('inquiries');
    }
};
